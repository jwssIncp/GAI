import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Request } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { IsCivilDate } from '../../common/validation/civil-date';
import { hasAllPermissions } from '../auth/application/services/permission-access';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../auth/domain/ports/permission-resolver.port';
import { RequirePermissions } from '../auth/presentation/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../auth/presentation/guards/permissions.guard';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../auth/presentation/guards/session-auth.guard';
import {
  CompaniesService,
  type ProjectUnitPlan,
} from '../companies/application/services/companies.service';
import { ProjectUnitSelectionDto } from '../projects/application/dto/create-project.dto';
import { ProjectResponseDto } from '../projects/application/dto/project-response.dto';
import { UpdateProjectDto } from '../projects/application/dto/update-project.dto';
import {
  ProjectActorContext,
  ProjectScopeService,
} from '../projects/application/services/project-scope.service';
import { UpdateProjectUseCase } from '../projects/application/use-cases/update-project.use-case';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../projects/domain/ports/project.repository.port';
import { ProjectEntity } from '../projects/infrastructure/persistence/project.entity';
import { ContractDataDto } from './contract.dto';
import {
  ContractAmendmentEntity,
  ContractEntity,
  type ContractSnapshot,
} from './contract.entity';
import { normalizeContract } from './contract.policy';
import { ContractService } from './contract.service';
import { ProjectContractDraftDto } from './project-with-contract';

/** Contrato informado na edição do cadastro: com `id`, edita; sem `id`, cria. */
export class RegistrationContractDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) id?: number;
  /** Revisão lida do contrato; obrigatória quando há `id`. */
  @ValidateIf((dto: RegistrationContractDto) => dto.id != null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  revision?: number;
  @ValidateNested()
  @Type(() => ProjectContractDraftDto)
  data!: ProjectContractDraftDto;
}

/** "Aditivo — 30 dias": aditivo de valor registrado junto com o cadastro. */
export class RegistrationAmendmentDto {
  @IsString() @Matches(/^-?\d{1,13}(\.\d{1,2})?$/) value_delta!: string;
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dated_on!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(24) installments?:
    | number
    | null;
}

export class UpdateProjectRegistrationDto {
  @ValidateNested() @Type(() => UpdateProjectDto) project!: UpdateProjectDto;
  @IsOptional()
  @ValidateNested()
  @Type(() => RegistrationContractDto)
  contract?: RegistrationContractDto;
  /** Motivo da alteração do contrato ou do aditivo (mínimo de 5 caracteres). */
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
  @IsOptional()
  @ValidateNested()
  @Type(() => RegistrationAmendmentDto)
  amendment?: RegistrationAmendmentDto;
  /** Conjunto final de unidades atendidas, com a quantidade de itens de cada uma. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique((unit: ProjectUnitSelectionDto) => unit?.company_unit_id)
  @ValidateNested({ each: true })
  @Type(() => ProjectUnitSelectionDto)
  units?: ProjectUnitSelectionDto[];
}

/** Campos de ContractDataDto, na ordem em que o contrato os guarda. */
const CONTRACT_DATA_KEYS = [
  'number',
  'company_id',
  'contracted_on',
  'starts_on',
  'ends_on',
  'original_value',
  'currency',
  'contracting_type',
  'segment',
  'client_sector',
  'commercial_origin',
  'commercial_origin_code',
  'expenses_paid_by',
  'tags_paid_by',
  'payment_plan',
  'recurring',
  'services',
  'estimated_assets',
  'scope',
  'commercial_terms',
  'year',
  'state',
  'survey_location',
  'partner_commission',
  'status',
] as const satisfies ReadonlyArray<keyof ContractDataDto>;

function forbidden(permission: string): never {
  throw new ForbiddenException({
    code: 'FORBIDDEN',
    message: `Permissão específica necessária: ${permission}`,
  });
}

function requireReason(reason: string | undefined): string {
  if (!reason || reason.trim().length < 5)
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message:
        'Informe o motivo da alteração do contrato com pelo menos cinco caracteres.',
    });
  return reason.trim();
}

/**
 * Edição do cadastro do projeto numa única transação: dados do projeto, contrato
 * (edição com versão ou criação), aditivo de valor e unidades atendidas.
 * Ou tudo é gravado, ou nada.
 */
@Injectable()
export class ProjectRegistrationEditService {
  constructor(
    private readonly ds: DataSource,
    private readonly updateProject: UpdateProjectUseCase,
    private readonly contracts: ContractService,
    private readonly companies: CompaniesService,
    private readonly scope: ProjectScopeService,
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
  ) {}

  async update(
    projectId: number,
    dto: UpdateProjectRegistrationDto,
    actor: ProjectActorContext,
  ): Promise<{ project: ProjectResponseDto; contract_id: number | null }> {
    if (dto.contract || dto.amendment)
      await this.require(actor, ['contracts:read', 'contracts:edit']);
    // O aditivo segue a mesma permissão da rota própria de aditivos.
    if (dto.amendment) await this.require(actor, ['contracts:amend']);

    const contractId = await this.ds.transaction(async (m) => {
      const current = await m.findOneBy(ProjectEntity, { id: projectId });
      if (!current)
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Projeto não encontrado.',
        });
      this.scope.assertCanAccessProject(actor, Number(current.organizationId));

      // Permissões das unidades antes de qualquer gravação.
      let plan: ProjectUnitPlan | null = null;
      if (dto.units) {
        plan = await this.companies.planProjectUnits(projectId, dto.units, m);
        if (plan.add.length || plan.update.length)
          await this.require(actor, ['project-units:assign']);
        if (plan.remove.length)
          await this.require(actor, ['project-units:remove']);
      }

      // 1. Dados do projeto.
      const project = await this.updateProject.execute(
        projectId,
        dto.project,
        actor,
        m,
      );

      // 2. Contrato: edita (gera versão só se algo mudou) ou cria.
      let id: number | null = dto.contract?.id ?? null;
      let revision = dto.contract?.revision ?? null;
      if (dto.contract?.id != null) {
        revision = await this.editContract(m, project, dto, actor);
      } else if (dto.contract) {
        const created = await this.createContract(
          m,
          project,
          dto.contract,
          actor,
        );
        id = created.id;
        revision = created.revision;
      }

      // 3. Aditivo de valor.
      if (dto.amendment) {
        if (id == null || revision == null)
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Informe o contrato do projeto para registrar o aditivo.',
          });
        await this.amend(m, project.id, id, revision, dto, actor);
      }

      // 4. Unidades atendidas.
      if (plan)
        await this.companies.applyProjectUnitPlan(
          { id: project.id, organizationId: project.organization_id },
          plan,
          actor.id,
          m,
        );

      return id;
    });

    const saved = await this.projects.findById(projectId);
    if (!saved)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    return {
      project: ProjectResponseDto.fromDomain(saved),
      contract_id: contractId,
    };
  }

  private async require(actor: ProjectActorContext, keys: string[]) {
    for (const key of keys)
      if (!(await hasAllPermissions(actor, [key], this.permissions)))
        forbidden(key);
  }

  /** Edita o contrato existente; devolve a revisão resultante. */
  private async editContract(
    m: EntityManager,
    project: ProjectResponseDto,
    dto: UpdateProjectRegistrationDto,
    actor: ProjectActorContext,
  ): Promise<number> {
    const input = dto.contract!;
    const row = await m.findOneBy(ContractEntity, {
      id: input.id!,
      projectId: project.id,
      organizationId: project.organization_id,
    });
    if (!row)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Contrato não encontrado neste projeto.',
      });
    const merged = this.mergeContract(row.data, input.data, project);
    if (!this.contractChanged(row.data, merged)) return input.revision!;
    const reason = requireReason(dto.reason);
    const edited = await this.contracts.edit(
      project.id,
      row.id,
      { ...merged, revision: input.revision!, reason },
      actor,
      m,
    );
    return edited.revision;
  }

  /**
   * Dados finais do contrato: o que veio no corpo sobre o que já está gravado
   * (campo ausente mantém o valor atual). Número, empresa e moeda não mudam aqui.
   */
  private mergeContract(
    currentData: ContractSnapshot,
    data: ProjectContractDraftDto,
    project: ProjectResponseDto,
  ): ContractDataDto {
    const current: Record<string, unknown> = {};
    for (const key of CONTRACT_DATA_KEYS) current[key] = currentData[key];
    const incoming = Object.fromEntries(
      Object.entries(data).filter(
        ([key, value]) =>
          value !== undefined && !['number', 'currency'].includes(key),
      ),
    );
    const merged = { ...current, ...incoming } as unknown as ContractDataDto;
    merged.number = currentData.number;
    merged.company_id = currentData.company_id;
    merged.currency = currentData.currency;
    merged.services = merged.services ?? [];
    const draft = currentData.status === 'draft';
    if (draft) {
      // Rascunho sem vigência própria acompanha as datas previstas do projeto.
      merged.starts_on = merged.starts_on || project.start_date || null;
      merged.ends_on = merged.ends_on || project.end_date || null;
    }
    const complete = Boolean(
      merged.contracted_on &&
      merged.starts_on &&
      merged.ends_on &&
      merged.original_value,
    );
    merged.status = draft && complete ? 'active' : currentData.status;
    return merged;
  }

  private contractChanged(current: ContractSnapshot, next: ContractDataDto) {
    const normalized = normalizeContract(next);
    return CONTRACT_DATA_KEYS.some(
      (key) =>
        JSON.stringify(normalized[key] ?? null) !==
        JSON.stringify(current[key] ?? null),
    );
  }

  /** Cria o contrato como no cadastro conjunto (projeto + contrato). */
  private async createContract(
    m: EntityManager,
    project: ProjectResponseDto,
    input: RegistrationContractDto,
    actor: ProjectActorContext,
  ) {
    // Sem `id`, só cria quando o projeto ainda não tem contrato em uso.
    const existing = await m.find(ContractEntity, {
      where: { projectId: project.id, organizationId: project.organization_id },
    });
    if (existing.some((row) => row.data.status !== 'archived'))
      throw new ConflictException({
        code: 'CONTRACT_CONFLICT',
        message:
          'O projeto já tem contrato. Atualize a página antes de continuar.',
      });
    const { number, currency, ...data } = input.data;
    const starts_on = data.starts_on || project.start_date || null;
    const ends_on = data.ends_on || project.end_date || null;
    const complete = Boolean(
      data.contracted_on && starts_on && ends_on && data.original_value,
    );
    return this.contracts.create(
      project.id,
      {
        ...data,
        starts_on,
        ends_on,
        number: number?.trim() || project.code || `PRJ-${project.id}`,
        company_id: project.company_id!,
        currency: currency ?? 'BRL',
        status: complete ? 'active' : 'draft',
      },
      actor,
      m,
    );
  }

  /** Registra o aditivo de valor com o próximo identificador "Aditivo N" livre. */
  private async amend(
    m: EntityManager,
    projectId: number,
    contractId: number,
    revision: number,
    dto: UpdateProjectRegistrationDto,
    actor: ProjectActorContext,
  ) {
    const reason = requireReason(dto.reason);
    const amendments = await m.find(ContractAmendmentEntity, {
      select: { identifier: true },
      where: { contractId, projectId },
    });
    const used = amendments
      .map((a) => /^Aditivo (\d+)$/i.exec(a.identifier.trim())?.[1])
      .filter((n): n is string => n != null)
      .map(Number);
    const next = Math.max(0, amendments.length, ...used) + 1;
    const amendment = dto.amendment!;
    await this.contracts.amend(
      projectId,
      contractId,
      {
        revision,
        reason,
        identifier: `Aditivo ${next}`,
        type: 'value',
        value_delta: amendment.value_delta,
        dated_on: amendment.dated_on,
        installments: amendment.installments ?? 1,
      },
      actor,
      m,
    );
  }
}

@Controller('projects')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class ProjectRegistrationEditController {
  constructor(private readonly service: ProjectRegistrationEditService) {}

  @Patch(':id/registration')
  @HttpCode(200)
  @RequirePermissions('projects:read', 'projects:update')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectRegistrationDto,
    @Req() req: Request,
  ) {
    const user = (req as Request & { user: AuthenticatedUser }).user;
    return this.service.update(id, dto, user);
  }
}
