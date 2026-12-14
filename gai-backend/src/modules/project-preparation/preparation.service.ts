import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { EntityManager, In, IsNull, LessThan, Not } from 'typeorm';
import { ProjectActivationHooks } from '../projects/application/services/project-activation-hooks';
import { hasAllPermissions } from '../auth/application/services/permission-access';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../auth/domain/ports/permission-resolver.port';
import { ContractEntity } from '../contracts/contract.entity';
import {
  ProjectActorContext,
  ProjectScopeService,
} from '../projects/application/services/project-scope.service';
import { ProjectEntity } from '../projects/infrastructure/persistence/project.entity';
import { ProjectStatusTransitionPolicy } from '../projects/domain/services/project-status-transition.policy';
import { OrganizationEntity } from '../organizations/infrastructure/persistence/organization.entity';
import { CompanyEntity } from '../companies/infrastructure/persistence/company.entity';
import { CompanyUnitEntity } from '../companies/infrastructure/persistence/company-unit.entity';
import { ProjectUnitEntity } from '../companies/infrastructure/persistence/project-unit.entity';
import { UserEntity } from '../auth/infrastructure/persistence/user.entity';
import { UserStatus } from '../auth/domain/enums/user.enums';
import {
  loadUserNames,
  userNameOf,
} from '../auth/application/services/user-names';
import { PreparationRepository } from './preparation.repository';
import { FinanceSettingsService } from '../finance-settings/finance-settings.service';
import {
  CreatePreparationDto,
  CreateTemplateDto,
  SaveAnswersDto,
  SaveEmailDto,
  UpdatePreparationDto,
  UpdateTemplateDto,
} from './preparation.dto';
import {
  PreparationAnswerEntity,
  PreparationAuditEntity,
  PreparationTemplateEntity,
  PreparationTemplateVersionEntity,
  ProjectPreparationEntity,
} from './preparation.entity';
import {
  allocations,
  applicability,
  formatAnswerValue,
  prefillValues,
  invalid,
  progress,
  validateAnswer,
  validateQuestions,
  validDate,
} from './domain/preparation.policy';
import { renderEmail, validateEmailTemplate } from './domain/preparation.email';
import { exportFileName, exportRows } from './domain/preparation.export';
import {
  PolicyAnswer,
  PreparationKind,
  PreparationQuestion,
} from './domain/preparation.types';

/** Canais de mensagem do kick-off: colunas da versão editada e do modelo. */
const MESSAGE_CHANNELS = {
  guidance: {
    snapshot: 'guidance',
    column: 'guidance',
    text: 'guidanceText',
    source: 'guidanceSourceRevision',
    version: 'guidanceVersion',
    by: 'guidanceUpdatedById',
    at: 'guidanceUpdatedAt',
    audit: 'GUIDANCE',
    missing:
      'O modelo de kick-off não tem mensagem ao técnico. Em Modelos, adicione a mensagem de referência.',
  },
  group: {
    snapshot: 'group_message',
    column: 'groupMessage',
    text: 'groupMessageText',
    source: 'groupMessageSourceRevision',
    version: 'groupMessageVersion',
    by: 'groupMessageUpdatedById',
    at: 'groupMessageUpdatedAt',
    audit: 'GROUP_MESSAGE',
    missing:
      'O modelo de kick-off não tem mensagem do grupo. Em Modelos, adicione a mensagem de referência.',
  },
} as const;
export type MessageChannel = keyof typeof MESSAGE_CHANNELS;

/** Chave de busca sem acentos e sem diferença de maiúsculas. */
function searchKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Injectable()
export class PreparationService implements OnModuleInit {
  constructor(
    private readonly repo: PreparationRepository,
    private readonly scope: ProjectScopeService,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
    private readonly activation: ProjectActivationHooks,
    private readonly financeSettings: FinanceSettingsService,
  ) {}
  onModuleInit() {
    // Kick-off automático quando o projeto é ativado (decisão de 24/11/2026).
    this.activation.register('kickoff', (event) =>
      this.ensureKickoff(event.projectId, event.actor).then(() => undefined),
    );
  }
  /**
   * Cria o kick-off do projeto, se ainda não houver um ativo (idempotente; vínculo pelo ID do
   * projeto, nunca pelo nome — I1/I2). Usa o modelo de kick-off mais recente não arquivado da
   * organização, como a tela; sem modelo, não cria nada. Retorna o ID criado ou null.
   */
  async ensureKickoff(projectId: number, actor: ProjectActorContext) {
    const project = await this.project(projectId, actor);
    const existing = await this.repo.manager
      .getRepository(ProjectPreparationEntity)
      .count({
        where: {
          organizationId: project.organizationId,
          projectId,
          kind: 'kickoff',
          status: Not('archived'),
        },
      });
    if (existing) return null;
    const template = await this.repo.manager
      .getRepository(PreparationTemplateEntity)
      .findOne({
        where: {
          organizationId: project.organizationId,
          kind: 'kickoff',
          archivedAt: IsNull(),
        },
        order: { id: 'DESC' },
      });
    if (!template) return null;
    const company = project.companyId
      ? await this.repo.manager.getRepository(CompanyEntity).findOneBy({
          id: project.companyId,
          organizationId: project.organizationId,
        })
      : null;
    const created = await this.create(
      projectId,
      {
        template_id: template.id,
        // Nome do cliente, como no "Novo kick-off" da tela.
        title: (company?.name ?? project.name).slice(0, 200),
      },
      actor,
      'project_activation',
    );
    return created.id;
  }
  private missing(): never {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: 'Preparação ou modelo não encontrado neste escopo',
    });
  }
  private conflict(
    message = 'Dados alterados por outra operação; recarregue antes de salvar',
  ): never {
    throw new ConflictException({ code: 'PREPARATION_CONFLICT', message });
  }
  private text(value: string): string {
    if (typeof value !== 'string' || !value.trim())
      invalid('Nome/título não pode ser vazio');
    return value.trim();
  }
  private async organization(id: number, actor: ProjectActorContext) {
    this.scope.assertCanAccessProject(actor, id);
    if (
      !(await this.repo.manager
        .getRepository(OrganizationEntity)
        .existsBy({ id }))
    )
      this.missing();
  }
  private async project(
    id: number,
    actor: ProjectActorContext,
    mutation = false,
  ) {
    const project = await this.repo.manager
      .getRepository(ProjectEntity)
      .findOneBy({ id });
    if (!project) this.missing();
    this.scope.assertCanAccessProject(actor, project.organizationId);
    if (
      mutation &&
      !ProjectStatusTransitionPolicy.allowsOperationalMutation(project.status)
    )
      throw new ConflictException({
        code: 'PROJECT_STATUS_BLOCKS_OPERATION',
        message: 'A situação do projeto não permite esta operação.',
      });
    return project;
  }
  private audit(
    manager: EntityManager,
    actor: ProjectActorContext,
    organizationId: number,
    operation: string,
    changes: Record<string, unknown>,
    projectId: number | null = null,
    preparationId: number | null = null,
    templateId: number | null = null,
  ) {
    return manager.getRepository(PreparationAuditEntity).save({
      organizationId,
      projectId,
      preparationId,
      templateId,
      operation,
      performedById: actor.id,
      changes: JSON.parse(JSON.stringify(changes)) as Record<string, unknown>,
    });
  }
  async listTemplates(organizationId: number, actor: ProjectActorContext) {
    await this.organization(organizationId, actor);
    const items = await this.repo.manager
      .getRepository(PreparationTemplateEntity)
      .find({ where: { organizationId }, order: { id: 'DESC' }, take: 200 });
    return {
      items: items.map((item) => this.templateSummary(item)),
      limit: 200,
    };
  }
  private templateSummary(item: PreparationTemplateEntity) {
    return {
      id: item.id,
      organization_id: item.organizationId,
      name: item.name,
      kind: item.kind,
      current_version: item.currentVersion,
      archived_at: item.archivedAt,
      updated_at: item.updatedAt,
    };
  }
  async getTemplate(
    organizationId: number,
    id: number,
    actor: ProjectActorContext,
  ) {
    await this.organization(organizationId, actor);
    const item = await this.repo.template(organizationId, id);
    if (!item) this.missing();
    const current = await this.repo.version(
      organizationId,
      id,
      item.currentVersion,
    );
    if (!current) this.missing();
    const versions = await this.repo.manager
      .getRepository(PreparationTemplateVersionEntity)
      .find({
        where: { organizationId, templateId: id },
        order: { version: 'DESC' },
        take: 100,
        select: {
          id: true,
          version: true,
          name: true,
          createdAt: true,
          createdById: true,
        },
      });
    return {
      ...this.templateSummary(item),
      questions: current.questions,
      email: current.email ?? null,
      guidance: current.guidance ?? null,
      group_message: current.groupMessage ?? null,
      versions: versions.map((v) => ({
        version: v.version,
        name: v.name,
        created_at: v.createdAt,
        created_by_id: v.createdById,
      })),
    };
  }
  async getVersion(
    organizationId: number,
    id: number,
    version: number,
    actor: ProjectActorContext,
  ) {
    await this.organization(organizationId, actor);
    if (!(await this.repo.template(organizationId, id))) this.missing();
    const row = await this.repo.version(organizationId, id, version);
    if (!row) this.missing();
    return {
      template_id: id,
      version: row.version,
      name: row.name,
      questions: row.questions,
      email: row.email ?? null,
      guidance: row.guidance ?? null,
      group_message: row.groupMessage ?? null,
      created_at: row.createdAt,
      created_by_id: row.createdById,
    };
  }
  async createTemplate(
    organizationId: number,
    dto: CreateTemplateDto,
    actor: ProjectActorContext,
  ) {
    await this.organization(organizationId, actor);
    const questions = validateQuestions(dto.questions);
    const email = validateEmailTemplate(dto.email, questions);
    const guidance = validateEmailTemplate(dto.guidance, questions);
    const groupMessage = validateEmailTemplate(dto.group_message, questions);
    const id = await this.repo.transaction(async (manager) => {
      const item = await manager.getRepository(PreparationTemplateEntity).save({
        organizationId,
        name: this.text(dto.name),
        kind: dto.kind,
        currentVersion: 1,
        archivedAt: null,
      });
      await manager.getRepository(PreparationTemplateVersionEntity).save({
        organizationId,
        templateId: item.id,
        version: 1,
        name: item.name,
        questions,
        email,
        guidance,
        groupMessage,
        createdById: actor.id,
      });
      await this.audit(
        manager,
        actor,
        organizationId,
        'TEMPLATE_CREATED',
        {
          version: 1,
          name: item.name,
          questions,
          email,
          guidance,
          group_message: groupMessage,
        },
        null,
        null,
        item.id,
      );
      return item.id;
    });
    return this.getTemplate(organizationId, id, actor);
  }
  async updateTemplate(
    organizationId: number,
    id: number,
    dto: UpdateTemplateDto,
    actor: ProjectActorContext,
  ) {
    await this.organization(organizationId, actor);
    const questions = validateQuestions(dto.questions);
    await this.repo.transaction(async (manager) => {
      const item = await this.repo.template(organizationId, id, manager);
      if (!item) this.missing();
      if (item.archivedAt)
        this.conflict('Modelo arquivado não pode ser editado');
      const versions = await manager
        .getRepository(PreparationTemplateVersionEntity)
        .find({ where: { organizationId, templateId: id } });
      const types = new Map<string, string>();
      versions.forEach((v) =>
        v.questions.forEach((q) => types.set(q.id, q.type)),
      );
      if (questions.some((q) => types.has(q.id) && types.get(q.id) !== q.type))
        invalid(
          'Mudança de tipo exige novo ID de pergunta; preserve a identidade das versões anteriores',
        );
      // Sem o campo, a versão nova mantém o e-mail da anterior (revalidado com as perguntas novas).
      const email = validateEmailTemplate(
        dto.email === undefined
          ? versions.find((v) => v.version === item.currentVersion)?.email
          : dto.email,
        questions,
      );
      const guidance = validateEmailTemplate(
        dto.guidance === undefined
          ? versions.find((v) => v.version === item.currentVersion)?.guidance
          : dto.guidance,
        questions,
      );
      const groupMessage = validateEmailTemplate(
        dto.group_message === undefined
          ? versions.find((v) => v.version === item.currentVersion)
              ?.groupMessage
          : dto.group_message,
        questions,
      );
      const name = this.text(dto.name);
      const changed = await manager
        .getRepository(PreparationTemplateEntity)
        .update(
          {
            id,
            organizationId,
            currentVersion: dto.expected_version,
            archivedAt: IsNull(),
          },
          { name, currentVersion: dto.expected_version + 1 },
        );
      if (changed.affected !== 1) this.conflict();
      await manager.getRepository(PreparationTemplateVersionEntity).save({
        organizationId,
        templateId: id,
        version: dto.expected_version + 1,
        name,
        questions,
        email,
        guidance,
        groupMessage,
        createdById: actor.id,
      });
      await this.audit(
        manager,
        actor,
        organizationId,
        'TEMPLATE_VERSION_CREATED',
        {
          before: { version: item.currentVersion, name: item.name },
          after: {
            version: dto.expected_version + 1,
            name,
            questions,
            email,
            guidance,
            group_message: groupMessage,
          },
        },
        null,
        null,
        id,
      );
    });
    return this.getTemplate(organizationId, id, actor);
  }
  async archiveTemplate(
    organizationId: number,
    id: number,
    revision: number,
    actor: ProjectActorContext,
  ) {
    await this.organization(organizationId, actor);
    await this.repo.transaction(async (manager) => {
      if (!(await this.repo.template(organizationId, id, manager)))
        this.missing();
      const changed = await manager
        .getRepository(PreparationTemplateEntity)
        .update(
          {
            id,
            organizationId,
            currentVersion: revision,
            archivedAt: IsNull(),
          },
          { archivedAt: new Date() },
        );
      if (changed.affected !== 1) this.conflict();
      await this.audit(
        manager,
        actor,
        organizationId,
        'TEMPLATE_ARCHIVED',
        { version: revision },
        null,
        null,
        id,
      );
    });
    return this.getTemplate(organizationId, id, actor);
  }
  async cloneTemplate(
    organizationId: number,
    id: number,
    actor: ProjectActorContext,
  ) {
    const original = await this.getTemplate(organizationId, id, actor);
    const clone = await this.createTemplate(
      organizationId,
      {
        name: `${original.name.slice(0, 185)} (cópia)`,
        kind: original.kind,
        questions: original.questions,
        email: original.email as Record<string, unknown> | null,
        guidance: original.guidance as Record<string, unknown> | null,
        group_message: original.group_message as Record<string, unknown> | null,
      },
      actor,
    );
    await this.audit(
      this.repo.manager,
      actor,
      organizationId,
      'TEMPLATE_CLONED',
      { source_template_id: id },
      null,
      null,
      clone.id,
    );
    return clone;
  }
  private async responsible(
    id: number | null | undefined,
    organizationId: number,
    manager: EntityManager,
  ) {
    if (
      id != null &&
      !(await manager
        .getRepository(UserEntity)
        .existsBy({ id, organizationId, status: UserStatus.ACTIVE }))
    )
      invalid(
        'Responsável deve ser um usuário ativo da organização do projeto',
      );
  }
  private async units(project: ProjectEntity, manager = this.repo.manager) {
    const links = await manager.getRepository(ProjectUnitEntity).find({
      where: {
        organizationId: project.organizationId,
        projectId: project.id,
      },
    });
    if (!links.length || !project.companyId) return [];
    const units = await manager.getRepository(CompanyUnitEntity).find({
      where: {
        id: In(links.map((link) => link.companyUnitId)),
        organizationId: project.organizationId,
        companyId: project.companyId,
      },
      order: { name: 'ASC' },
    });
    return units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      address: [unit.address, unit.number, unit.city, unit.state]
        .filter(Boolean)
        .join(', '),
      // Cidade e UF separadas: contagem de estados/cidades e resumo por UF (endereços do kick-off).
      city: unit.city?.trim() || null,
      state: /^[A-Za-z]{2}$/.test(unit.state?.trim() ?? '')
        ? unit.state!.trim().toUpperCase()
        : null,
    }));
  }
  async context(projectId: number, actor: ProjectActorContext) {
    const project = await this.project(projectId, actor);
    const company = project.companyId
      ? await this.repo.manager.getRepository(CompanyEntity).findOneBy({
          id: project.companyId,
          organizationId: project.organizationId,
        })
      : null;
    const organization = await this.repo.manager
      .getRepository(OrganizationEntity)
      .findOneBy({ id: project.organizationId });
    const users = await this.repo.manager.getRepository(UserEntity).find({
      where: {
        organizationId: project.organizationId,
        status: UserStatus.ACTIVE,
      },
      select: { id: true, login: true },
      order: { login: 'ASC' },
      take: 500,
    });
    return {
      project: {
        id: project.id,
        name: project.name,
        organization_id: project.organizationId,
        status: project.status,
      },
      // Nome da organização dona do projeto: aparece no lugar da opção ORGANIZATION_OPTION.
      organization: organization
        ? {
            id: organization.id,
            name: organization.tradeName ?? organization.legalName,
          }
        : null,
      company: company ? { id: company.id, name: company.name } : null,
      units: await this.units(project),
      responsible_users: users.map((user) => ({
        id: user.id,
        label: user.login,
      })),
    };
  }
  async list(projectId: number, actor: ProjectActorContext) {
    const project = await this.project(projectId, actor);
    const instances = await this.repo.manager
      .getRepository(ProjectPreparationEntity)
      .find({
        where: { organizationId: project.organizationId, projectId },
        order: { id: 'DESC' },
        take: 100,
      });
    const loaded = await Promise.all(
      instances.map(async (row) => ({
        row,
        answers: await this.repo.answers(row),
      })),
    );
    // Nomes de responsáveis, aprovadores e quem respondeu, numa consulta só.
    const names = await this.userNames(loaded);
    const items = loaded.map(({ row, answers }) =>
      this.view(row, answers, names),
    );
    return { items, limit: 100 };
  }
  async create(
    projectId: number,
    dto: CreatePreparationDto,
    actor: ProjectActorContext,
    /** Origem registrada no histórico: tela ou ativação do projeto. */
    origin: 'manual' | 'project_activation' = 'manual',
  ) {
    const project = await this.project(projectId, actor, true);
    validDate(dto.scheduled_date);
    validDate(dto.due_date);
    const id = await this.repo.transaction(async (manager) => {
      const template = await this.repo.template(
        project.organizationId,
        dto.template_id,
        manager,
      );
      if (!template) this.missing();
      if (template.archivedAt)
        this.conflict('Modelo arquivado não pode originar novas instâncias');
      const version = await this.repo.version(
        project.organizationId,
        template.id,
        dto.template_version ?? template.currentVersion,
        manager,
      );
      if (!version) this.missing();
      await this.responsible(
        dto.responsible_user_id,
        project.organizationId,
        manager,
      );
      const row = await manager.getRepository(ProjectPreparationEntity).save({
        organizationId: project.organizationId,
        projectId,
        templateVersionId: version.id,
        kind: template.kind,
        title: this.text(dto.title),
        snapshot: {
          name: version.name,
          version: version.version,
          questions: version.questions,
          email: version.email ?? null,
          guidance: version.guidance ?? null,
          group_message: version.groupMessage ?? null,
        },
        status: 'draft',
        revision: 1,
        responsibleUserId: dto.responsible_user_id ?? null,
        scheduledDate: dto.scheduled_date ?? null,
        dueDate: dto.due_date ?? null,
        notes: null,
        createdById: actor.id,
        approvedById: null,
        approvedAt: null,
      });
      await this.audit(
        manager,
        actor,
        project.organizationId,
        'INSTANCE_CREATED',
        {
          snapshot: row.snapshot,
          title: row.title,
          responsible_user_id: row.responsibleUserId,
          scheduled_date: row.scheduledDate,
          due_date: row.dueDate,
          origin,
        },
        projectId,
        row.id,
        template.id,
      );
      // Pré-preenchimento na criação (uma vez), a partir do contrato e das unidades.
      await this.applyPrefill(manager, project, row, 1, actor);
      return row.id;
    });
    return this.get(projectId, id, actor);
  }
  /**
   * "Aplicar dados do projeto": preenche, sem sobrescrever, as perguntas ainda sem
   * resposta a partir do contrato e das unidades. Retorna quantas foram preenchidas.
   */
  async prefill(
    projectId: number,
    id: number,
    revision: number,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    const applied = await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.revision !== revision) this.conflict();
      this.editable(row);
      return this.applyPrefill(manager, project, row, revision, actor);
    });
    return { ...(await this.get(projectId, id, actor)), prefilled: applied };
  }
  private async applyPrefill(
    manager: EntityManager,
    project: ProjectEntity,
    row: ProjectPreparationEntity,
    revision: number,
    actor: ProjectActorContext,
  ) {
    if (!row.snapshot.questions.some((q) => q.prefill)) return 0;
    // Dados do contrato só para quem pode lê-los (princípio: uma permissão por dado).
    const canReadContracts = await hasAllPermissions(
      actor,
      ['contracts:read'],
      this.permissions,
    );
    const contracts = canReadContracts
      ? (
          await manager.getRepository(ContractEntity).find({
            where: {
              organizationId: project.organizationId,
              projectId: project.id,
            },
          })
        ).filter((c) => c.data.status !== 'cancelled')
      : [];
    const assets = contracts.filter((c) => c.data.estimated_assets != null);
    const payers = [
      ...new Set(contracts.flatMap((c) => c.data.expenses_paid_by ?? [])),
    ];
    const units = await this.units(project, manager);
    const existing = await this.repo.answers(row, manager);
    const values = prefillValues(row.snapshot.questions, existing, {
      contract: canReadContracts
        ? {
            services: contracts.flatMap((c) => c.data.services ?? []),
            estimatedAssets: assets.length
              ? assets.reduce((s, c) => s + Number(c.data.estimated_assets), 0)
              : null,
            // Só quando todos os contratos concordam.
            expensesPaidBy: payers.length === 1 ? payers[0] : null,
          }
        : null,
      unitIds: units.map((unit) => unit.id),
    });
    if (!values.length) return 0;
    for (const item of values) {
      const before = existing.find((a) => a.questionId === item.questionId);
      await manager.getRepository(PreparationAnswerEntity).save({
        id: before?.id,
        organizationId: project.organizationId,
        projectId: project.id,
        preparationId: row.id,
        questionId: item.questionId,
        state: 'completed',
        value: item.value,
        notes: before?.notes ?? null,
        responsibleUserId: before?.responsibleUserId ?? null,
        dueDate: before?.dueDate ?? null,
        answeredById: actor.id,
        answeredAt: new Date(),
        realized: before?.realized ?? false,
        realizedAt: before?.realizedAt ?? null,
        realizedById: before?.realizedById ?? null,
      });
    }
    await this.claim(manager, row, revision);
    await this.audit(
      manager,
      actor,
      project.organizationId,
      'ANSWERS_PREFILLED',
      {
        applied: values.map((item) => ({
          question_id: item.questionId,
          source: item.source,
          value: item.value,
        })),
        revision: revision + 1,
      },
      project.id,
      row.id,
    );
    return values.length;
  }
  private async scopedInstance(
    project: ProjectEntity,
    id: number,
    manager = this.repo.manager,
  ) {
    const instance = await this.repo.instance(
      project.organizationId,
      project.id,
      id,
      manager,
    );
    if (!instance) this.missing();
    return instance;
  }
  private editable(instance: ProjectPreparationEntity) {
    if (['approved', 'archived'].includes(instance.status))
      this.conflict(
        'Instância aprovada ou arquivada não pode ser editada; reabra uma aprovação antes de alterar',
      );
  }
  private async claim(
    manager: EntityManager,
    row: ProjectPreparationEntity,
    revision: number,
    changes: Partial<ProjectPreparationEntity> = {},
  ) {
    const changed = await manager
      .getRepository(ProjectPreparationEntity)
      .update(
        {
          id: row.id,
          organizationId: row.organizationId,
          projectId: row.projectId,
          revision,
        },
        { ...changes, revision: revision + 1 },
      );
    if (changed.affected !== 1) this.conflict();
  }
  /** Nomes (em lote) dos usuários citados nas preparações e respostas. */
  private userNames(
    loaded: Array<{
      row: ProjectPreparationEntity;
      answers: PreparationAnswerEntity[];
    }>,
  ) {
    return loadUserNames(
      this.repo.manager,
      loaded.flatMap(({ row, answers }) => [
        row.responsibleUserId,
        row.approvedById,
        ...answers.flatMap((a) => [
          a.responsibleUserId,
          a.answeredById,
          a.realizedById,
        ]),
      ]),
    );
  }
  private view(
    row: ProjectPreparationEntity,
    answers: PreparationAnswerEntity[],
    names: Map<number, string>,
  ) {
    const enabled = applicability(row.snapshot.questions, answers);
    return {
      id: row.id,
      organization_id: row.organizationId,
      project_id: row.projectId,
      kind: row.kind,
      title: row.title,
      template_version_id: row.templateVersionId,
      snapshot: row.snapshot,
      revision: row.revision,
      status: row.status,
      responsible_user_id: row.responsibleUserId,
      responsible_user_name: userNameOf(names, row.responsibleUserId),
      scheduled_date: row.scheduledDate,
      due_date: row.dueDate,
      notes: row.notes,
      approved_by_id: row.approvedById,
      approved_by_name: userNameOf(names, row.approvedById),
      approved_at: row.approvedAt,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
      progress: progress(row.snapshot.questions, answers),
      answers: row.snapshot.questions.map((q) => {
        const a = answers.find((answer) => answer.questionId === q.id);
        return {
          question_id: q.id,
          applicable: enabled.get(q.id)!,
          state: a?.state ?? 'pending',
          value: a?.value ?? null,
          notes: a?.notes ?? null,
          responsible_user_id: a?.responsibleUserId ?? null,
          responsible_user_name: userNameOf(names, a?.responsibleUserId),
          due_date: a?.dueDate ?? null,
          answered_by_id: a?.answeredById ?? null,
          answered_by_name: userNameOf(names, a?.answeredById),
          answered_at: a?.answeredAt ?? null,
          realized: a?.realized ?? false,
          realized_by_name: userNameOf(names, a?.realizedById ?? undefined),
          realized_at: a?.realizedAt ?? null,
          allocations: allocations(a?.value ?? null),
        };
      }),
    };
  }
  async get(projectId: number, id: number, actor: ProjectActorContext) {
    const project = await this.project(projectId, actor);
    const row = await this.scopedInstance(project, id);
    const answers = await this.repo.answers(row);
    const names = await this.userNames([{ row, answers }]);
    return this.view(row, answers, names);
  }
  async update(
    projectId: number,
    id: number,
    dto: UpdatePreparationDto,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    validDate(dto.scheduled_date);
    validDate(dto.due_date);
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.revision !== dto.revision) this.conflict();
      this.editable(row);
      await this.responsible(
        dto.responsible_user_id,
        project.organizationId,
        manager,
      );
      const changes: Partial<ProjectPreparationEntity> = {};
      if (dto.title !== undefined) changes.title = this.text(dto.title);
      if (dto.responsible_user_id !== undefined)
        changes.responsibleUserId = dto.responsible_user_id;
      if (dto.scheduled_date !== undefined)
        changes.scheduledDate = dto.scheduled_date;
      if (dto.due_date !== undefined) changes.dueDate = dto.due_date;
      if (dto.notes !== undefined) changes.notes = dto.notes;
      await this.claim(manager, row, dto.revision, changes);
      await this.audit(
        manager,
        actor,
        project.organizationId,
        'INSTANCE_UPDATED',
        {
          before: {
            title: row.title,
            responsibleUserId: row.responsibleUserId,
            scheduledDate: row.scheduledDate,
            dueDate: row.dueDate,
            notes: row.notes,
          },
          after: changes,
          revision: dto.revision + 1,
        },
        projectId,
        id,
      );
    });
    return this.get(projectId, id, actor);
  }
  private async validateAll(
    questions: PreparationQuestion[],
    answers: PolicyAnswer[],
    project: ProjectEntity,
    manager: EntityManager,
  ) {
    const enabled = applicability(questions, answers);
    const unitIds = new Set(
      (await this.units(project, manager)).map((unit) => unit.id),
    );
    for (const answer of answers) {
      if (!enabled.get(answer.questionId)) continue;
      const q = questions.find(
        (question) => question.id === answer.questionId,
      )!;
      validateAnswer(q, answer, answers);
      if (
        q.type === 'unit_allocations' &&
        Array.isArray(answer.value) &&
        (answer.value as Array<{ unit_id: number }>).some(
          (row) => !unitIds.has(row.unit_id),
        )
      )
        invalid('Unidade não vinculada à empresa e ao projeto deste escopo');
    }
  }
  /** Quem marcou e quando: só muda quando o realizado muda; omitido mantém o atual. */
  private realizedFields(
    realized: boolean | undefined,
    before: PreparationAnswerEntity | undefined,
    actorId: number,
  ) {
    const current = before?.realized ?? false;
    if (realized === undefined || realized === current)
      return {
        realized: current,
        realizedAt: before?.realizedAt ?? null,
        realizedById: before?.realizedById ?? null,
      };
    return realized
      ? { realized: true, realizedAt: new Date(), realizedById: actorId }
      : { realized: false, realizedAt: null, realizedById: null };
  }
  async saveAnswers(
    projectId: number,
    id: number,
    dto: SaveAnswersDto,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.revision !== dto.revision) this.conflict();
      this.editable(row);
      const existing = await this.repo.answers(row, manager);
      const merged = new Map<string, PolicyAnswer>(
        existing.map((answer) => [answer.questionId, answer]),
      );
      if (
        new Set(dto.answers.map((answer) => answer.question_id)).size !==
        dto.answers.length
      )
        invalid('Não repita uma pergunta no mesmo lote');
      for (const answer of dto.answers) {
        if (!row.snapshot.questions.some((q) => q.id === answer.question_id))
          invalid('Pergunta não pertence à versão desta instância');
        validDate(answer.due_date);
        await this.responsible(
          answer.responsible_user_id,
          project.organizationId,
          manager,
        );
        const previous = merged.get(answer.question_id);
        merged.set(answer.question_id, {
          questionId: answer.question_id,
          state: answer.state,
          value: answer.value,
          notes: answer.notes ?? null,
          realized: answer.realized ?? previous?.realized ?? false,
        });
      }
      const answers = [...merged.values()];
      const enabled = applicability(row.snapshot.questions, answers);
      if (
        dto.answers.some(
          (answer) =>
            !enabled.get(answer.question_id) ||
            !row.snapshot.questions.find((q) => q.id === answer.question_id)!
              .visible,
        )
      )
        invalid(
          'Pergunta oculta ou desabilitada por condição não pode receber alterações',
        );
      await this.validateAll(row.snapshot.questions, answers, project, manager);
      await this.claim(manager, row, dto.revision, { status: 'in_progress' });
      for (const answer of dto.answers) {
        const before = existing.find(
          (item) => item.questionId === answer.question_id,
        );
        const saved = await manager
          .getRepository(PreparationAnswerEntity)
          .save({
            id: before?.id,
            organizationId: project.organizationId,
            projectId,
            preparationId: id,
            questionId: answer.question_id,
            state: answer.state,
            value: answer.value,
            notes: answer.notes ?? null,
            responsibleUserId:
              answer.responsible_user_id === undefined
                ? (before?.responsibleUserId ?? null)
                : answer.responsible_user_id,
            dueDate:
              answer.due_date === undefined
                ? (before?.dueDate ?? null)
                : answer.due_date,
            answeredById: actor.id,
            answeredAt: answer.state === 'pending' ? null : new Date(),
            ...this.realizedFields(answer.realized, before, actor.id),
          });
        await this.audit(
          manager,
          actor,
          project.organizationId,
          'ANSWER_SAVED',
          {
            question_id: answer.question_id,
            question_label: row.snapshot.questions.find(
              (q) => q.id === answer.question_id,
            )!.label,
            before: before ?? null,
            after: saved,
            revision: dto.revision + 1,
          },
          projectId,
          id,
        );
      }
    });
    return this.get(projectId, id, actor);
  }
  async transition(
    projectId: number,
    id: number,
    revision: number,
    action: 'approve' | 'reopen' | 'archive',
    actor: ProjectActorContext,
    reason?: string,
  ) {
    const why = reason?.trim() ?? '';
    if (action !== 'approve' && why.length < 5)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message:
          action === 'reopen'
            ? 'Informe o motivo da reabertura (mínimo de 5 caracteres).'
            : 'Informe o motivo da exclusão (mínimo de 5 caracteres).',
      });
    const project = await this.project(projectId, actor, true);
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.revision !== revision) this.conflict();
      const changes: Partial<ProjectPreparationEntity> = {};
      if (action === 'approve') {
        this.editable(row);
        const answers = await this.repo.answers(row, manager);
        await this.validateAll(
          row.snapshot.questions,
          answers,
          project,
          manager,
        );
        const missing = progress(
          row.snapshot.questions,
          answers,
        ).missing_required;
        if (missing.length)
          this.conflict(
            `Perguntas obrigatórias pendentes: ${missing.join(', ')}`,
          );
        Object.assign(changes, {
          status: 'approved',
          approvedById: actor.id,
          approvedAt: new Date(),
        });
      } else if (action === 'reopen') {
        if (row.status !== 'approved')
          this.conflict('Somente uma instância aprovada pode ser reaberta');
        Object.assign(changes, {
          status: 'in_progress',
          approvedById: null,
          approvedAt: null,
        });
      } else {
        this.editable(row);
        changes.status = 'archived';
      }
      await this.claim(manager, row, revision, changes);
      await this.audit(
        manager,
        actor,
        project.organizationId,
        `INSTANCE_${action.toUpperCase()}`,
        {
          before: row.status,
          after: changes,
          revision: revision + 1,
          ...(why ? { reason: why } : {}),
        },
        projectId,
        id,
      );
    });
    return this.get(projectId, id, actor);
  }
  async history(
    projectId: number,
    id: number,
    actor: ProjectActorContext,
    beforeId?: number,
  ) {
    const project = await this.project(projectId, actor);
    await this.scopedInstance(project, id);
    const rows = await this.repo.manager
      .getRepository(PreparationAuditEntity)
      .find({
        where: {
          organizationId: project.organizationId,
          projectId,
          preparationId: id,
          ...(beforeId ? { id: LessThan(beforeId) } : {}),
        },
        order: { id: 'DESC' },
        take: 50,
      });
    const names = await loadUserNames(
      this.repo.manager,
      rows.map((row) => row.performedById),
    );
    return {
      items: rows.map((row) => ({
        id: row.id,
        operation: row.operation,
        performed_by_id: row.performedById,
        performed_by_name: userNameOf(names, row.performedById),
        created_at: row.createdAt,
        changes: row.changes,
      })),
      next_before_id: rows.length === 50 ? rows.at(-1)!.id : null,
    };
  }
  /**
   * Planilha (.xlsx) do kick-off: só o visível, na numeração da tela, com observações.
   * Exige permissão própria de exportação (dados pessoais dos focais) e fica no histórico.
   */
  async exportWorkbook(
    projectId: number,
    id: number,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor);
    const row = await this.scopedInstance(project, id);
    const answers = await this.repo.answers(row);
    const organization = await this.repo.manager
      .getRepository(OrganizationEntity)
      .findOneBy({ id: project.organizationId });
    const summary = progress(row.snapshot.questions, answers);
    const rows = exportRows({
      title: row.title,
      status: row.status,
      scheduledDate: row.scheduledDate,
      templateName: row.snapshot.name,
      templateVersion: row.snapshot.version,
      questions: row.snapshot.questions,
      answers,
      applicable: applicability(row.snapshot.questions, answers),
      realized: {
        done: summary.realized,
        total: summary.total,
        percent: summary.realized_percent,
      },
      organizationName: organization
        ? (organization.tradeName ?? organization.legalName)
        : '',
      units: await this.units(project),
    });
    await this.audit(
      this.repo.manager,
      actor,
      project.organizationId,
      'EXPORTED',
      { revision: row.revision, format: 'xlsx', rows: rows.length },
      projectId,
      id,
    );
    return { rows, fileName: exportFileName(row.title) };
  }
  /**
   * Kick-offs não concluídos da organização do usuário, em projetos que ainda aceitam
   * operação (alerta ⚠ da sub-aba Kick-off, como no sistema anterior).
   */
  async openSummary(actor: ProjectActorContext) {
    if (!actor.organizationId) return { open: 0 };
    const rows = await this.repo.manager
      .getRepository(ProjectPreparationEntity)
      .createQueryBuilder('preparation')
      .innerJoin(
        ProjectEntity,
        'project',
        'project.id = preparation.projectId AND project.organizationId = preparation.organizationId',
      )
      .select('project.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('preparation.organizationId = :organization', {
        organization: actor.organizationId,
      })
      .andWhere('preparation.kind = :kind', { kind: 'kickoff' })
      .andWhere('preparation.status IN (:...statuses)', {
        statuses: ['draft', 'in_progress'],
      })
      .groupBy('project.status')
      .getRawMany<{ status: ProjectEntity['status']; count: string }>();
    return {
      open: rows
        .filter((r) =>
          ProjectStatusTransitionPolicy.allowsOperationalMutation(r.status),
        )
        .reduce((sum, r) => sum + Number(r.count), 0),
    };
  }
  /**
   * Lista geral (entrada da aba Kick-off, como no sistema anterior): kick-offs de todos os
   * projetos da organização, sem os excluídos. Em andamento primeiro e, dentro de cada grupo,
   * os mais recentes primeiro. A busca (cliente ou projeto) ignora acentos e maiúsculas.
   */
  async listOrganization(
    query: {
      kind: PreparationKind;
      search?: string;
      status?: 'open' | 'approved';
      organization_id?: number;
      page: number;
      page_size: number;
    },
    actor: ProjectActorContext,
  ) {
    const organizationId = this.scope.resolveOrganizationFilter(
      actor,
      query.organization_id,
    );
    const page = { page: query.page, page_size: query.page_size };
    if (!organizationId)
      return { items: [], ...page, total: 0, total_pages: 0 };
    const rows = await this.repo.manager
      .getRepository(ProjectPreparationEntity)
      .find({
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          createdAt: true,
        },
        where: {
          organizationId,
          kind: query.kind,
          status: Not('archived' as const),
        },
      });
    const projects = new Map(
      (rows.length
        ? await this.repo.manager.getRepository(ProjectEntity).find({
            select: { id: true, name: true, status: true },
            where: {
              organizationId,
              id: In([...new Set(rows.map((row) => row.projectId))]),
            },
          })
        : []
      ).map((project) => [Number(project.id), project]),
    );
    const open = (status: string) =>
      status === 'draft' || status === 'in_progress';
    const term = searchKey(query.search ?? '');
    const filtered = rows
      .filter((row) => projects.has(Number(row.projectId)))
      .filter(
        (row) =>
          !query.status ||
          (query.status === 'open'
            ? open(row.status)
            : row.status === 'approved'),
      )
      .filter(
        (row) =>
          !term ||
          searchKey(row.title).includes(term) ||
          searchKey(projects.get(Number(row.projectId))!.name).includes(term),
      )
      .sort(
        (a, b) =>
          Number(open(b.status)) - Number(open(a.status)) ||
          Number(b.id) - Number(a.id),
      );
    const start = (query.page - 1) * query.page_size;
    const pageIds = filtered
      .slice(start, start + query.page_size)
      .map((row) => Number(row.id));
    const full = pageIds.length
      ? await this.repo.manager
          .getRepository(ProjectPreparationEntity)
          .findBy({ organizationId, id: In(pageIds) })
      : [];
    const answers = pageIds.length
      ? await this.repo.manager.getRepository(PreparationAnswerEntity).find({
          where: { organizationId, preparationId: In(pageIds) },
          order: { id: 'ASC' },
        })
      : [];
    const items = pageIds.map((id) => {
      const row = full.find((r) => Number(r.id) === id)!;
      const project = projects.get(Number(row.projectId))!;
      const summary = progress(
        row.snapshot.questions,
        answers.filter((a) => Number(a.preparationId) === id),
      );
      return {
        id: row.id,
        project_id: row.projectId,
        project_name: project.name,
        project_status: project.status,
        /** O projeto ainda aceita operação (concluir, reabrir, responder). */
        project_operational:
          ProjectStatusTransitionPolicy.allowsOperationalMutation(
            project.status,
          ),
        kind: row.kind,
        title: row.title,
        status: row.status,
        revision: row.revision,
        scheduled_date: row.scheduledDate,
        created_at: row.createdAt,
        approved_at: row.approvedAt,
        progress: {
          realized: summary.realized,
          total: summary.total,
          realized_percent: summary.realized_percent,
        },
      };
    });
    return {
      items,
      ...page,
      total: filtered.length,
      total_pages: Math.ceil(filtered.length / query.page_size),
    };
  }
  /**
   * E-mail ao cliente: gerado pelo modelo da organização (snapshot do kick-off) e, se houver,
   * a versão editada, com aviso quando as respostas mudaram depois dela. Não envia nada.
   */
  async email(projectId: number, id: number, actor: ProjectActorContext) {
    const project = await this.project(projectId, actor);
    const row = await this.scopedInstance(project, id);
    const view = await this.emailView(project, row);
    await this.audit(
      this.repo.manager,
      actor,
      project.organizationId,
      'EMAIL_GENERATED',
      {
        revision: row.revision,
        edited: view.edited,
        stale: view.stale,
        pendings: view.pendings,
      },
      projectId,
      id,
    );
    return view;
  }
  async saveEmail(
    projectId: number,
    id: number,
    dto: SaveEmailDto,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    const text = dto.text.replace(/\r\n?/g, '\n');
    if (!text.trim()) invalid('O e-mail não pode ficar vazio');
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      this.emailEditable(row);
      if (dto.source_revision > row.revision)
        invalid('Revisão de origem do e-mail inválida');
      // Uma edição sobre texto já desatualizado continua desatualizada.
      const source =
        row.emailText !== null ? row.emailSourceRevision : dto.source_revision;
      await this.claimEmail(manager, row, dto.email_version, {
        emailText: text,
        emailSourceRevision: source,
        emailUpdatedById: actor.id,
        emailUpdatedAt: new Date(),
      });
      // Sem o texto no histórico: o e-mail tem dados pessoais (focais) (LGPD).
      await this.audit(
        manager,
        actor,
        project.organizationId,
        'EMAIL_EDITED',
        {
          email_version: dto.email_version + 1,
          characters: text.length,
          source_revision: source,
          stale: (source ?? 0) < row.revision,
        },
        projectId,
        id,
      );
    });
    return this.emailView(project, await this.scopedInstance(project, id));
  }
  async restoreEmail(
    projectId: number,
    id: number,
    emailVersion: number,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      this.emailEditable(row);
      if (row.emailText === null)
        this.conflict('Não há versão editada do e-mail para restaurar');
      await this.claimEmail(manager, row, emailVersion, {
        emailText: null,
        emailSourceRevision: null,
        emailUpdatedById: actor.id,
        emailUpdatedAt: new Date(),
      });
      await this.audit(
        manager,
        actor,
        project.organizationId,
        'EMAIL_RESTORED',
        { email_version: emailVersion + 1 },
        projectId,
        id,
      );
    });
    return this.emailView(project, await this.scopedInstance(project, id));
  }
  private emailEditable(row: ProjectPreparationEntity) {
    // Concluído pode ter o e-mail editado (é enviado depois da reunião); arquivado não.
    if (row.status === 'archived')
      this.conflict('Kick-off excluído não pode ter o e-mail editado');
    if (!row.snapshot.email)
      this.conflict('O modelo deste kick-off não tem e-mail ao cliente');
  }
  /** Concorrência própria do e-mail: não disputa a revisão com quem responde o kick-off. */
  private async claimEmail(
    manager: EntityManager,
    row: ProjectPreparationEntity,
    emailVersion: number,
    changes: Partial<ProjectPreparationEntity>,
  ) {
    const changed = await manager
      .getRepository(ProjectPreparationEntity)
      .update(
        {
          id: row.id,
          organizationId: row.organizationId,
          projectId: row.projectId,
          emailVersion,
        },
        { ...changes, emailVersion: emailVersion + 1 },
      );
    if (changed.affected !== 1)
      this.conflict(
        'O e-mail foi alterado por outro usuário. Recarregue para ver a versão atual.',
      );
  }
  /**
   * Mensagens de WhatsApp do kick-off, como no sistema anterior:
   * - guidance: mensagem ao técnico (Kick-off e "PASSAR INFORMAÇÕES..." de Pendências - Campo);
   * - group: descrição e primeira mensagem do grupo ("CRIAR GRUPO WHATSAPP PROJETO").
   * Geradas pelo modelo da organização com as respostas do kick-off e os Parâmetros financeiros
   * vigentes. Kick-offs criados antes de o modelo ter a mensagem usam a do modelo atual. A versão
   * editada fica no kick-off, com controle de concorrência próprio.
   */
  async message(
    channel: MessageChannel,
    projectId: number,
    id: number,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor);
    const row = await this.scopedInstance(project, id);
    const view = await this.messageView(channel, project, row);
    // Sem o texto no histórico: a mensagem tem dados pessoais (focais) (LGPD).
    await this.audit(
      this.repo.manager,
      actor,
      project.organizationId,
      `${MESSAGE_CHANNELS[channel].audit}_GENERATED`,
      { revision: row.revision, edited: view.edited, stale: view.stale },
      projectId,
      id,
    );
    return view;
  }
  /**
   * Nome de um item como está no modelo da organização (para editar na linha do kick-off).
   * O texto original é o da primeira versão do modelo em que o item aparece.
   */
  async questionLabel(
    projectId: number,
    id: number,
    questionId: string,
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor);
    const row = await this.scopedInstance(project, id);
    const { template, current, versions } = await this.instanceTemplate(
      project.organizationId,
      row,
    );
    const question = current.questions.find((q) => q.id === questionId);
    if (!question)
      this.conflict('O item não existe mais na versão atual do modelo');
    const first = versions
      .slice()
      .sort((a, b) => a.version - b.version)
      .find((v) => v.questions.some((q) => q.id === questionId));
    return {
      question_id: questionId,
      label: question.label,
      original_label:
        first?.questions.find((q) => q.id === questionId)?.label ??
        question.label,
      template_id: template.id,
      template_version: template.currentVersion,
    };
  }
  /**
   * Edita o nome de um item a partir da tela do kick-off: publica uma nova versão do modelo e
   * leva o novo texto aos kick-offs em andamento desse modelo. Concluídos e excluídos continuam
   * com o texto da versão em que foram fechados.
   */
  async renameQuestion(
    projectId: number,
    id: number,
    questionId: string,
    dto: { template_version: number; label: string },
    actor: ProjectActorContext,
  ) {
    const project = await this.project(projectId, actor, true);
    const label = dto.label.replace(/\s+/g, ' ').trim();
    if (!label) invalid('Informe o texto do item');
    const result = await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (!['draft', 'in_progress'].includes(row.status))
        this.conflict('Só é possível editar itens de um kick-off em andamento');
      const { template, current } = await this.instanceTemplate(
        project.organizationId,
        row,
        manager,
      );
      if (template.archivedAt)
        this.conflict('Modelo arquivado não pode ser editado');
      if (template.currentVersion !== dto.template_version) this.conflict();
      const before = current.questions.find((q) => q.id === questionId);
      if (!before)
        this.conflict('O item não existe mais na versão atual do modelo');
      if (before.label === label)
        return {
          version: template.currentVersion,
          migrated: 0,
          changed: false,
        };
      const questions = validateQuestions(
        current.questions.map((q) =>
          q.id === questionId ? { ...q, label } : q,
        ),
      );
      const next = template.currentVersion + 1;
      const changed = await manager
        .getRepository(PreparationTemplateEntity)
        .update(
          {
            id: template.id,
            organizationId: project.organizationId,
            currentVersion: template.currentVersion,
            archivedAt: IsNull(),
          },
          { currentVersion: next },
        );
      if (changed.affected !== 1) this.conflict();
      const created = await manager
        .getRepository(PreparationTemplateVersionEntity)
        .save({
          organizationId: project.organizationId,
          templateId: template.id,
          version: next,
          name: current.name,
          questions,
          email: current.email ?? null,
          guidance: current.guidance ?? null,
          groupMessage: current.groupMessage ?? null,
          createdById: actor.id,
        });
      await this.audit(
        manager,
        actor,
        project.organizationId,
        'TEMPLATE_VERSION_CREATED',
        {
          before: { version: template.currentVersion, name: current.name },
          after: { version: next, name: current.name, questions },
          origin: 'item_renamed_in_preparation',
          question_id: questionId,
        },
        null,
        null,
        template.id,
      );
      const versionIds = (
        await manager.getRepository(PreparationTemplateVersionEntity).find({
          select: { id: true },
          where: {
            organizationId: project.organizationId,
            templateId: template.id,
          },
        })
      ).map((v) => v.id);
      const open = await manager.getRepository(ProjectPreparationEntity).find({
        where: {
          organizationId: project.organizationId,
          templateVersionId: In(versionIds),
          status: In(['draft', 'in_progress']),
        },
      });
      let migrated = 0;
      for (const item of open) {
        const own = item.snapshot.questions.find((q) => q.id === questionId);
        if (!own || own.label === label) continue;
        // Quem estava na versão anterior passa inteiro para a nova (só o texto do item mudou);
        // quem está numa versão mais antiga recebe apenas o novo texto do item.
        const onCurrent = item.templateVersionId === current.id;
        const snapshot = {
          ...item.snapshot,
          ...(onCurrent ? { version: next } : {}),
          questions: item.snapshot.questions.map((q) =>
            q.id === questionId ? { ...q, label } : q,
          ),
        };
        await manager.getRepository(ProjectPreparationEntity).update(
          { id: item.id, organizationId: project.organizationId },
          {
            snapshot,
            ...(onCurrent ? { templateVersionId: created.id } : {}),
          },
        );
        await this.audit(
          manager,
          actor,
          project.organizationId,
          'QUESTION_RENAMED',
          {
            question_id: questionId,
            before: own.label,
            after: label,
            template_version: onCurrent ? next : item.snapshot.version,
          },
          item.projectId,
          item.id,
        );
        migrated++;
      }
      return { version: next, migrated, changed: true };
    });
    return {
      template_version: result.version,
      migrated: result.migrated,
      changed: result.changed,
    };
  }
  /** Modelo do kick-off, sua versão atual e todas as versões. */
  private async instanceTemplate(
    organizationId: number,
    row: ProjectPreparationEntity,
    manager = this.repo.manager,
  ) {
    const own = await manager
      .getRepository(PreparationTemplateVersionEntity)
      .findOneBy({ id: row.templateVersionId, organizationId });
    if (!own) this.missing();
    const template = await this.repo.template(
      organizationId,
      own.templateId,
      manager,
    );
    if (!template) this.missing();
    const versions = await manager
      .getRepository(PreparationTemplateVersionEntity)
      .find({ where: { organizationId, templateId: template.id } });
    const current = versions.find((v) => v.version === template.currentVersion);
    if (!current) this.missing();
    return { template, current, versions };
  }
  async saveMessage(
    channel: MessageChannel,
    projectId: number,
    id: number,
    dto: { version: number; source_revision: number; text: string },
    actor: ProjectActorContext,
  ) {
    const config = MESSAGE_CHANNELS[channel];
    const project = await this.project(projectId, actor, true);
    const text = dto.text.replace(/\r\n?/g, '\n');
    if (!text.trim()) invalid('A mensagem não pode ficar vazia');
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.status === 'archived')
        this.conflict('Kick-off excluído não pode ter a mensagem editada');
      if (dto.source_revision > row.revision)
        invalid('Revisão de origem da mensagem inválida');
      const source =
        row[config.text] !== null ? row[config.source] : dto.source_revision;
      await this.claimMessage(channel, manager, row, dto.version, {
        [config.text]: text,
        [config.source]: source,
        [config.by]: actor.id,
        [config.at]: new Date(),
      });
      await this.audit(
        manager,
        actor,
        project.organizationId,
        `${config.audit}_EDITED`,
        {
          version: dto.version + 1,
          characters: text.length,
          source_revision: source,
          stale: (source ?? 0) < row.revision,
        },
        projectId,
        id,
      );
    });
    return this.messageView(
      channel,
      project,
      await this.scopedInstance(project, id),
    );
  }
  async restoreMessage(
    channel: MessageChannel,
    projectId: number,
    id: number,
    version: number,
    actor: ProjectActorContext,
  ) {
    const config = MESSAGE_CHANNELS[channel];
    const project = await this.project(projectId, actor, true);
    await this.repo.transaction(async (manager) => {
      const row = await this.scopedInstance(project, id, manager);
      if (row.status === 'archived')
        this.conflict('Kick-off excluído não pode ter a mensagem editada');
      if (row[config.text] === null)
        this.conflict('Não há versão editada da mensagem para restaurar');
      await this.claimMessage(channel, manager, row, version, {
        [config.text]: null,
        [config.source]: null,
        [config.by]: actor.id,
        [config.at]: new Date(),
      });
      await this.audit(
        manager,
        actor,
        project.organizationId,
        `${config.audit}_RESTORED`,
        { version: version + 1 },
        projectId,
        id,
      );
    });
    return this.messageView(
      channel,
      project,
      await this.scopedInstance(project, id),
    );
  }
  private async claimMessage(
    channel: MessageChannel,
    manager: EntityManager,
    row: ProjectPreparationEntity,
    version: number,
    changes: Partial<ProjectPreparationEntity>,
  ) {
    const column = MESSAGE_CHANNELS[channel].version;
    const changed = await manager
      .getRepository(ProjectPreparationEntity)
      .update(
        {
          id: row.id,
          organizationId: row.organizationId,
          projectId: row.projectId,
          [column]: version,
        },
        { ...changes, [column]: version + 1 },
      );
    if (changed.affected !== 1)
      this.conflict(
        'A mensagem foi alterada por outro usuário. Recarregue para ver a versão atual.',
      );
  }
  /** Modelo da mensagem: o do kick-off ou, se ele for anterior à mensagem, o do modelo atual. */
  private async messageTemplate(
    channel: MessageChannel,
    row: ProjectPreparationEntity,
  ) {
    const key = MESSAGE_CHANNELS[channel].snapshot;
    const own = row.snapshot[key];
    if (own) return own;
    const versions = this.repo.manager.getRepository(
      PreparationTemplateVersionEntity,
    );
    const origin = await versions.findOneBy({
      id: row.templateVersionId,
      organizationId: row.organizationId,
    });
    const template = origin
      ? await this.repo.template(row.organizationId, origin.templateId)
      : null;
    const current = template
      ? await this.repo.version(
          row.organizationId,
          template.id,
          template.currentVersion,
        )
      : null;
    const value = current?.[MESSAGE_CHANNELS[channel].column];
    return value ? validateEmailTemplate(value, row.snapshot.questions) : null;
  }
  private async messageView(
    channel: MessageChannel,
    project: ProjectEntity,
    row: ProjectPreparationEntity,
  ) {
    const config = MESSAGE_CHANNELS[channel];
    const template = await this.messageTemplate(channel, row);
    if (!template) this.conflict(config.missing);
    const answers = await this.repo.answers(row);
    const organization = await this.repo.manager
      .getRepository(OrganizationEntity)
      .findOneBy({ id: project.organizationId });
    const settings = await this.financeSettings
      .valuesAt(project.organizationId)
      .catch(() => null);
    const finance = {
      dailyRate: settings?.default_daily_rate ?? null,
      weekendRate: settings?.weekend_daily_rate ?? null,
      paymentDays: settings?.technician_payment_days ?? null,
    };
    const created = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(row.createdAt);
    const generated = renderEmail(template, {
      questions: row.snapshot.questions,
      answers,
      applicable: applicability(row.snapshot.questions, answers),
      organizationName: organization
        ? (organization.tradeName ?? organization.legalName)
        : '',
      clientName: row.title,
      meetingDate: row.scheduledDate ?? created,
      now: new Date(),
      units: await this.units(project),
      finance,
    });
    const text = row[config.text];
    const source = row[config.source];
    const by = row[config.by];
    const edited = text !== null;
    const names = edited
      ? await loadUserNames(this.repo.manager, [by])
      : new Map<number, string>();
    // Só os parâmetros que aparecem no modelo da mensagem.
    const model = JSON.stringify(template);
    return {
      original: generated.text,
      text: text ?? generated.text,
      edited,
      stale: edited && (source ?? 0) < row.revision,
      revision: row.revision,
      version: row[config.version],
      updated_by_name: edited ? userNameOf(names, by) : null,
      updated_at: edited ? row[config.at] : null,
      /** Parâmetros financeiros que faltam (as linhas deles saem da mensagem). */
      missing_settings: [
        ...(model.includes('{daily_rate}') && !finance.dailyRate
          ? ['default_daily_rate']
          : []),
        ...(model.includes('{weekend_rate}') && !finance.weekendRate
          ? ['weekend_daily_rate']
          : []),
        ...(model.includes('{payment:') && !finance.paymentDays?.length
          ? ['technician_payment_days']
          : []),
      ],
    };
  }
  private async emailView(
    project: ProjectEntity,
    row: ProjectPreparationEntity,
  ) {
    if (!row.snapshot.email)
      this.conflict(
        'O modelo deste kick-off não tem e-mail ao cliente. Use um kick-off criado a partir de um modelo com e-mail.',
      );
    const answers = await this.repo.answers(row);
    const organization = await this.repo.manager
      .getRepository(OrganizationEntity)
      .findOneBy({ id: project.organizationId });
    const created = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(row.createdAt);
    const generated = renderEmail(row.snapshot.email, {
      questions: row.snapshot.questions,
      answers,
      applicable: applicability(row.snapshot.questions, answers),
      organizationName: organization
        ? (organization.tradeName ?? organization.legalName)
        : '',
      clientName: row.title,
      // Prazo das pendências pela data da reunião; a de criação é a reserva.
      meetingDate: row.scheduledDate ?? created,
      now: new Date(),
      units: await this.units(project),
    });
    const edited = row.emailText !== null;
    const names = edited
      ? await loadUserNames(this.repo.manager, [row.emailUpdatedById])
      : new Map<number, string>();
    return {
      subject: generated.subject,
      original: generated.text,
      text: row.emailText ?? generated.text,
      strong_lines: generated.strong_lines,
      pending_title: row.snapshot.email.pending_title,
      pendings: generated.pendings,
      edited,
      // Respostas mudaram depois da edição: avisar e oferecer gerar de novo.
      stale: edited && (row.emailSourceRevision ?? 0) < row.revision,
      revision: row.revision,
      email_version: row.emailVersion,
      updated_by_name: edited ? userNameOf(names, row.emailUpdatedById) : null,
      updated_at: edited ? row.emailUpdatedAt : null,
    };
  }
  async communication(
    projectId: number,
    id: number,
    actor: ProjectActorContext,
    channel: 'email' | 'guidance',
  ) {
    const instance = await this.get(projectId, id, actor);
    const context = await this.context(projectId, actor);
    const users = new Map(
      context.responsible_users.map((user) => [user.id, user.label]),
    );
    const lines = [
      channel === 'email'
        ? 'Ata e orientações de preparação'
        : 'Orientações para a equipe técnica',
      `Projeto: ${context.project.name}`,
      `Empresa: ${context.company?.name ?? 'Não vinculada'}`,
      `Documento: ${instance.title} — ${instance.snapshot.name} v${instance.snapshot.version}`,
      `Situação: ${instance.status}`,
      `Responsável: ${users.get(instance.responsible_user_id ?? -1) ?? 'Não definido'}`,
      `Data: ${instance.scheduled_date ?? 'Não definida'} | Prazo: ${instance.due_date ?? 'Não definido'}`,
      ...context.units.map((unit) => `Unidade: ${unit.name} — ${unit.address}`),
      '',
    ];
    for (const question of instance.snapshot.questions) {
      const answer = instance.answers.find(
        (a) => a.question_id === question.id,
      )!;
      if (!question.visible || !answer.applicable || answer.state === 'pending')
        continue;
      const value =
        answer.state === 'not_applicable'
          ? 'Não aplicável'
          : formatAnswerValue(question, answer.value, {
              organizationName: context.organization?.name ?? '',
              unitName: (unitId) =>
                context.units.find((unit) => unit.id === unitId)?.name ??
                'Unidade desvinculada',
            });
      lines.push(
        `[${question.category}] ${question.label}: ${value}`,
        ...(answer.notes ? [`Observações: ${answer.notes}`] : []),
      );
    }
    if (instance.notes) lines.push(`Observações gerais: ${instance.notes}`);
    lines.push('', 'Conteúdo para revisão. Esta prévia não foi enviada.');
    await this.audit(
      this.repo.manager,
      actor,
      context.project.organization_id,
      'COMMUNICATION_PREVIEW',
      { channel, revision: instance.revision },
      projectId,
      id,
    );
    return {
      channel,
      recipient: null,
      subject: `${instance.kind === 'kickoff' ? 'Kick-off' : 'Checklist do cliente'} — ${context.project.name}`,
      body: lines.join('\n'),
      delivery_status: 'preview_only' as const,
    };
  }
}
