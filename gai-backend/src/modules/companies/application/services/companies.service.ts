import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import { EntityManager, Repository } from 'typeorm';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../../organizations/domain/ports/organization.repository.port';
import { ProjectEntity } from '../../../projects/infrastructure/persistence/project.entity';
import { CompanyAuditOperation } from '../../domain/enums/company-audit-operation.enum';
import { isValidCnpj, normalizeCnpj } from '../../domain/cnpj';
import {
  isValidBrazilianPhone,
  normalizeBrazilianPhone,
} from '../../../field-agents/domain/validation/brazilian-contact';
import { UserRole } from '../../../auth/domain/enums/user.enums';
import {
  loadUserNames,
  userNameOf,
} from '../../../auth/application/services/user-names';
import { CompanyStatus } from '../../domain/enums/company-status.enum';
import { CompanyUnitStatus } from '../../domain/enums/company-unit-status.enum';
import {
  AssignProjectUnitDto,
  CreateCompanyDto,
  CreateCompanyUnitDto,
  UpdateCompanyDto,
  UpdateCompanyUnitDto,
} from '../dto/company-inputs.dto';
import {
  ListCompaniesQueryDto,
  ListCompanyUnitsQueryDto,
} from '../dto/company-query.dto';
import {
  CompanyListResponseDto,
  CompanyResponseDto,
  CompanyUnitListResponseDto,
  CompanyUnitResponseDto,
  ProjectUnitListResponseDto,
  ProjectUnitResponseDto,
} from '../dto/company-response.dto';
import {
  CompanyActorContext,
  CompanyScopeService,
} from './company-scope.service';
import { CompanyEntity } from '../../infrastructure/persistence/company.entity';
import { CompanyUnitEntity } from '../../infrastructure/persistence/company-unit.entity';
import { ProjectUnitEntity } from '../../infrastructure/persistence/project-unit.entity';
import {
  type AssignProjectUnitResult,
  type RemoveProjectUnitResult,
  TypeOrmCompaniesRepository,
} from '../../infrastructure/persistence/typeorm-companies.repository';

/** Unidade escolhida para o projeto, com a quantidade estimada de itens. */
export interface ProjectUnitSelection {
  company_unit_id: number;
  estimated_assets?: number | null;
}

/** Diferença entre as unidades vinculadas e o conjunto desejado. */
export interface ProjectUnitPlan {
  add: ProjectUnitSelection[];
  remove: number[];
  update: ProjectUnitSelection[];
}

@Injectable()
export class CompaniesService {
  constructor(
    private readonly repository: TypeOrmCompaniesRepository,
    private readonly scope: CompanyScopeService,
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly organizations: OrganizationRepository,
    @InjectRepository(ProjectEntity)
    private readonly projects: Repository<ProjectEntity>,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(CompaniesService.name);
  }

  async createCompany(
    dto: CreateCompanyDto,
    actor: CompanyActorContext,
  ): Promise<CompanyResponseDto> {
    const organizationId = this.scope.resolveOrganizationForCreate(
      actor,
      dto.organization_id,
    );
    const organization = await this.organizations.findById(organizationId);
    if (!organization) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Organização não encontrada.',
      });
    }
    if (!organization.isActive()) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Não é possível cadastrar cliente em organização inativa.',
      });
    }
    const document = this.normalizeDocument(dto.document);
    this.normalizeContactFields(dto, dto.country ?? 'BR');
    if (document) {
      await this.assertUniqueDocument(organizationId, document);
    }
    this.assertStatusPermission(
      actor,
      CompanyStatus.ACTIVE,
      dto.status ?? CompanyStatus.ACTIVE,
    );
    const company = new CompanyEntity();
    Object.assign(company, {
      organizationId,
      name: this.cleanRequired(dto.name, 'name'),
      corporateName: this.clean(dto.corporate_name),
      document,
      stateRegistration: this.clean(dto.state_registration),
      municipalRegistration: this.clean(dto.municipal_registration),
      email: this.clean(dto.email),
      phone: this.clean(dto.phone),
      zipcode: this.clean(dto.zipcode),
      address: this.clean(dto.address),
      number: this.clean(dto.number),
      complement: this.clean(dto.complement),
      district: this.clean(dto.district),
      city: this.clean(dto.city),
      state: this.clean(dto.state),
      country: this.clean(dto.country) ?? 'BR',
      status: dto.status ?? CompanyStatus.ACTIVE,
      deletedAt: dto.status === CompanyStatus.INACTIVE ? new Date() : null,
      metadata: dto.metadata ?? null,
      createdById: actor.id,
      updatedById: actor.id,
    });
    const saved = await this.repository.saveCompanyWithAudit(company, {
      operation: CompanyAuditOperation.CREATE,
      performedBy: actor.id,
      changes: {
        organization_id: { before: null, after: organizationId },
        name: { before: null, after: company.name },
        document: { before: null, after: company.document },
        status: { before: null, after: company.status },
      },
    });
    this.logger.info({
      operation: 'CREATE_COMPANY',
      companyId: saved.id,
      organizationId,
    });
    return CompanyResponseDto.fromEntity(saved);
  }

  async listCompanies(
    query: ListCompaniesQueryDto,
    actor: CompanyActorContext,
  ): Promise<CompanyListResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 20;
    const { items, total } = await this.repository.listCompanies({
      page,
      pageSize,
      organizationId: this.scope.resolveOrganizationFilter(
        actor,
        query.organization_id,
      ),
      status: query.status,
      document: query.document,
      city: query.city,
      state: query.state,
      search: query.search,
    });
    return {
      items: items.map((item) => CompanyResponseDto.fromEntity(item)),
      page,
      page_size: pageSize,
      total_items: total,
      total_pages: total === 0 ? 0 : Math.ceil(total / pageSize),
    };
  }

  async getCompany(
    id: number,
    actor: CompanyActorContext,
  ): Promise<CompanyResponseDto> {
    const company = await this.findCompanyOrFail(id);
    this.scope.assertCanAccessOrganization(actor, company.organizationId);
    // Detalhe: nomes da organização e de quem criou/alterou (a tela não mostra "#id").
    const [organization, users] = await Promise.all([
      this.organizations.findById(Number(company.organizationId)),
      loadUserNames(this.projects.manager, [
        company.createdById,
        company.updatedById,
      ]),
    ]);
    return {
      ...CompanyResponseDto.fromEntity(company),
      organization_name: organization
        ? organization.tradeName || organization.legalName
        : null,
      created_by_name: userNameOf(users, company.createdById),
      updated_by_name: userNameOf(users, company.updatedById),
    };
  }

  async updateCompany(
    id: number,
    dto: UpdateCompanyDto,
    actor: CompanyActorContext,
  ): Promise<CompanyResponseDto> {
    const company = await this.findCompanyOrFail(id);
    this.scope.assertCanAccessOrganization(actor, company.organizationId);
    if (company.deletedAt) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Reative a empresa antes de editar seus dados.',
      });
    }
    this.normalizeContactFields(
      dto,
      dto.country === undefined ? company.country : dto.country,
    );
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    if (dto.name !== undefined) {
      this.change(
        changes,
        company,
        'name',
        this.cleanRequired(dto.name, 'name'),
      );
    }
    if (dto.corporate_name !== undefined) {
      this.change(
        changes,
        company,
        'corporateName',
        this.clean(dto.corporate_name),
      );
    }
    if (dto.document !== undefined) {
      const document = this.normalizeDocument(dto.document);
      if (document) {
        await this.assertUniqueDocument(
          company.organizationId,
          document,
          company.id,
        );
      }
      this.change(changes, company, 'document', document);
    }
    if (dto.state_registration !== undefined)
      this.change(
        changes,
        company,
        'stateRegistration',
        this.clean(dto.state_registration),
      );
    if (dto.municipal_registration !== undefined)
      this.change(
        changes,
        company,
        'municipalRegistration',
        this.clean(dto.municipal_registration),
      );
    if (dto.email !== undefined)
      this.change(changes, company, 'email', this.clean(dto.email));
    if (dto.phone !== undefined)
      this.change(changes, company, 'phone', this.clean(dto.phone));
    if (dto.zipcode !== undefined)
      this.change(changes, company, 'zipcode', this.clean(dto.zipcode));
    if (dto.address !== undefined)
      this.change(changes, company, 'address', this.clean(dto.address));
    if (dto.number !== undefined)
      this.change(changes, company, 'number', this.clean(dto.number));
    if (dto.complement !== undefined)
      this.change(changes, company, 'complement', this.clean(dto.complement));
    if (dto.district !== undefined)
      this.change(changes, company, 'district', this.clean(dto.district));
    if (dto.city !== undefined)
      this.change(changes, company, 'city', this.clean(dto.city));
    if (dto.state !== undefined)
      this.change(changes, company, 'state', this.clean(dto.state));
    if (dto.country !== undefined)
      this.change(changes, company, 'country', this.clean(dto.country));
    if (dto.status !== undefined && dto.status !== company.status) {
      this.assertStatusPermission(actor, company.status, dto.status);
      this.change(changes, company, 'status', dto.status);
      this.change(
        changes,
        company,
        'deletedAt',
        dto.status === CompanyStatus.INACTIVE ? new Date() : null,
      );
    }
    if (dto.metadata !== undefined) {
      this.change(changes, company, 'metadata', dto.metadata ?? null);
    }
    if (Object.keys(changes).length === 0) {
      return CompanyResponseDto.fromEntity(company);
    }
    company.updatedById = actor.id;
    const saved = await this.repository.saveCompanyWithAudit(company, {
      operation: CompanyAuditOperation.UPDATE,
      performedBy: actor.id,
      changes,
    });
    return CompanyResponseDto.fromEntity(saved);
  }

  async changeCompanyStatus(
    id: number,
    action: 'deactivate' | 'reactivate',
    actor: CompanyActorContext,
  ): Promise<CompanyResponseDto> {
    const company = await this.findCompanyOrFail(id);
    this.scope.assertCanAccessOrganization(actor, company.organizationId);
    const nextStatus =
      action === 'deactivate' ? CompanyStatus.INACTIVE : CompanyStatus.ACTIVE;
    if (company.status === nextStatus) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'A situação do cliente não permite esta operação.',
      });
    }
    const beforeStatus = company.status;
    const beforeDeletedAt = company.deletedAt;
    company.status = nextStatus;
    company.deletedAt =
      nextStatus === CompanyStatus.INACTIVE ? new Date() : null;
    company.updatedById = actor.id;
    const saved = await this.repository.saveCompanyWithAudit(company, {
      operation:
        action === 'deactivate'
          ? CompanyAuditOperation.DEACTIVATE
          : CompanyAuditOperation.REACTIVATE,
      performedBy: actor.id,
      changes: {
        status: { before: beforeStatus, after: company.status },
        deleted_at: {
          before: beforeDeletedAt?.toISOString() ?? null,
          after: company.deletedAt?.toISOString() ?? null,
        },
      },
    });
    return CompanyResponseDto.fromEntity(saved);
  }

  async createUnit(
    companyId: number,
    dto: CreateCompanyUnitDto,
    actor: CompanyActorContext,
  ): Promise<CompanyUnitResponseDto> {
    const company = await this.findCompanyOrFail(companyId);
    this.scope.assertCanAccessOrganization(actor, company.organizationId);
    if (company.status !== CompanyStatus.ACTIVE) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'A situação do cliente não permite esta operação.',
      });
    }
    const unit = new CompanyUnitEntity();
    Object.assign(unit, {
      organizationId: company.organizationId,
      companyId,
      name: this.cleanRequired(dto.name, 'name'),
      code: this.clean(dto.code),
      zipcode: this.clean(dto.zipcode),
      address: this.clean(dto.address),
      number: this.clean(dto.number),
      complement: this.clean(dto.complement),
      district: this.clean(dto.district),
      city: this.clean(dto.city),
      state: this.clean(dto.state),
      country: this.clean(dto.country) ?? 'BR',
      status: CompanyUnitStatus.ACTIVE,
      metadata: dto.metadata ?? null,
      createdById: actor.id,
      updatedById: actor.id,
    });
    const saved = await this.repository.saveUnitWithAudit(unit, {
      operation: CompanyAuditOperation.CREATE,
      performedBy: actor.id,
      changes: {
        company_id: { before: null, after: companyId },
        name: { before: null, after: unit.name },
        status: { before: null, after: unit.status },
      },
    });
    return CompanyUnitResponseDto.fromEntity(saved);
  }

  async listUnits(
    companyId: number,
    query: ListCompanyUnitsQueryDto,
    actor: CompanyActorContext,
  ): Promise<CompanyUnitListResponseDto> {
    const company = await this.findCompanyOrFail(companyId);
    this.scope.assertCanAccessOrganization(actor, company.organizationId);
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 20;
    const { items, total } = await this.repository.listUnits({
      page,
      pageSize,
      companyId,
      organizationId: company.organizationId,
      status: query.status,
      city: query.city,
      state: query.state,
      search: query.search,
    });
    return {
      items: items.map((item) => CompanyUnitResponseDto.fromEntity(item)),
      page,
      page_size: pageSize,
      total_items: total,
      total_pages: total === 0 ? 0 : Math.ceil(total / pageSize),
    };
  }

  async getUnit(
    companyId: number,
    unitId: number,
    actor: CompanyActorContext,
  ): Promise<CompanyUnitResponseDto> {
    const unit = await this.findUnitOrFail(companyId, unitId);
    this.scope.assertCanAccessOrganization(actor, unit.organizationId);
    return CompanyUnitResponseDto.fromEntity(unit);
  }

  async updateUnit(
    companyId: number,
    unitId: number,
    dto: UpdateCompanyUnitDto,
    actor: CompanyActorContext,
  ): Promise<CompanyUnitResponseDto> {
    const unit = await this.findUnitOrFail(companyId, unitId);
    this.scope.assertCanAccessOrganization(actor, unit.organizationId);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    if (dto.name !== undefined) {
      this.change(changes, unit, 'name', this.cleanRequired(dto.name, 'name'));
    }
    if (dto.code !== undefined) {
      this.change(changes, unit, 'code', this.clean(dto.code));
    }
    if (dto.metadata !== undefined) {
      this.change(changes, unit, 'metadata', dto.metadata ?? null);
    }
    if (Object.keys(changes).length === 0) {
      return CompanyUnitResponseDto.fromEntity(unit);
    }
    unit.updatedById = actor.id;
    const saved = await this.repository.saveUnitWithAudit(unit, {
      operation: CompanyAuditOperation.UPDATE,
      performedBy: actor.id,
      changes,
    });
    return CompanyUnitResponseDto.fromEntity(saved);
  }

  async changeUnitStatus(
    companyId: number,
    unitId: number,
    action: 'deactivate' | 'reactivate',
    actor: CompanyActorContext,
  ): Promise<CompanyUnitResponseDto> {
    const unit = await this.findUnitOrFail(companyId, unitId);
    this.scope.assertCanAccessOrganization(actor, unit.organizationId);
    const nextStatus =
      action === 'deactivate'
        ? CompanyUnitStatus.INACTIVE
        : CompanyUnitStatus.ACTIVE;
    if (unit.status === nextStatus) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'A situação da unidade não permite esta operação.',
      });
    }
    const beforeStatus = unit.status;
    const beforeDeletedAt = unit.deletedAt;
    unit.status = nextStatus;
    unit.deletedAt =
      nextStatus === CompanyUnitStatus.INACTIVE ? new Date() : null;
    unit.updatedById = actor.id;
    const saved = await this.repository.saveUnitWithAudit(unit, {
      operation:
        action === 'deactivate'
          ? CompanyAuditOperation.DEACTIVATE
          : CompanyAuditOperation.REACTIVATE,
      performedBy: actor.id,
      changes: {
        status: { before: beforeStatus, after: unit.status },
        deleted_at: {
          before: beforeDeletedAt?.toISOString() ?? null,
          after: unit.deletedAt?.toISOString() ?? null,
        },
      },
    });
    return CompanyUnitResponseDto.fromEntity(saved);
  }

  async assignProjectUnit(
    projectId: number,
    dto: AssignProjectUnitDto,
    actor: CompanyActorContext,
  ): Promise<ProjectUnitResponseDto> {
    const project = await this.findProjectOrFail(projectId);
    this.scope.assertCanAccessOrganization(actor, project.organizationId);
    if (!project.companyId) {
      throw new ConflictException({
        code: 'PROJECT_HAS_NO_COMPANY',
        message: 'O projeto não tem cliente vinculado.',
        details: { project_id: projectId },
      });
    }

    const result = await this.repository.assignProjectUnitWithAudit({
      projectId,
      organizationId: project.organizationId,
      companyUnitId: dto.company_unit_id,
      performedBy: actor.id,
    });
    return this.projectUnitOrThrow(result, projectId, dto.company_unit_id);
  }

  /**
   * Unidades escolhidas na criação do projeto, na mesma transação da criação:
   * mesmas regras do vínculo avulso (unidade ativa, do mesmo cliente e organização).
   */
  async assignUnitsToNewProject(
    project: { id: number; organizationId: number },
    units: ProjectUnitSelection[],
    performedBy: number,
    manager: EntityManager,
  ): Promise<void> {
    for (const unit of units) {
      const result = await this.repository.assignProjectUnitWithAudit(
        {
          projectId: project.id,
          organizationId: project.organizationId,
          companyUnitId: unit.company_unit_id,
          estimatedAssets: unit.estimated_assets ?? null,
          performedBy,
        },
        manager,
      );
      this.projectUnitOrThrow(result, project.id, unit.company_unit_id);
    }
  }

  /**
   * Compara as unidades vinculadas (não removidas) com o conjunto final desejado:
   * o que acrescentar, o que remover e de quais muda a quantidade de itens.
   */
  async planProjectUnits(
    projectId: number,
    desired: ProjectUnitSelection[],
    manager: EntityManager,
  ): Promise<ProjectUnitPlan> {
    const current = await manager.find(ProjectUnitEntity, {
      where: { projectId },
    });
    const currentById = new Map(
      current.map((unit) => [Number(unit.companyUnitId), unit]),
    );
    const desiredIds = new Set(desired.map((unit) => unit.company_unit_id));
    return {
      add: desired.filter((unit) => !currentById.has(unit.company_unit_id)),
      remove: [...currentById.keys()].filter((id) => !desiredIds.has(id)),
      update: desired.filter((unit) => {
        const existing = currentById.get(unit.company_unit_id);
        return (
          existing !== undefined &&
          (existing.estimatedAssets ?? null) !== (unit.estimated_assets ?? null)
        );
      }),
    };
  }

  /**
   * Aplica o plano de unidades na transação de quem chama, com as mesmas regras e
   * auditoria das rotas avulsas de vincular e remover unidade.
   */
  async applyProjectUnitPlan(
    project: { id: number; organizationId: number },
    plan: ProjectUnitPlan,
    performedBy: number,
    manager: EntityManager,
  ): Promise<void> {
    for (const companyUnitId of plan.remove) {
      const result = await this.repository.removeProjectUnitWithAudit(
        {
          projectId: project.id,
          organizationId: project.organizationId,
          companyUnitId,
          performedBy,
        },
        manager,
      );
      this.removedProjectUnitOrThrow(result, companyUnitId);
    }
    await this.assignUnitsToNewProject(project, plan.add, performedBy, manager);
    for (const unit of plan.update) {
      const result =
        await this.repository.updateProjectUnitEstimatedAssetsWithAudit(
          {
            projectId: project.id,
            organizationId: project.organizationId,
            companyUnitId: unit.company_unit_id,
            estimatedAssets: unit.estimated_assets ?? null,
            performedBy,
          },
          manager,
        );
      this.removedProjectUnitOrThrow(result, unit.company_unit_id);
    }
  }

  private projectUnitOrThrow(
    result: AssignProjectUnitResult,
    projectId: number,
    companyUnitId: number,
  ): ProjectUnitResponseDto {
    if (result.kind === 'success') {
      return ProjectUnitResponseDto.fromEntity(
        result.projectUnit,
        result.companyUnit,
      );
    }

    switch (result.kind) {
      case 'project_not_found':
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Projeto não encontrado.',
        });
      case 'project_has_no_company':
        throw new ConflictException({
          code: 'PROJECT_HAS_NO_COMPANY',
          message: 'O projeto não tem cliente vinculado.',
          details: { project_id: projectId },
        });
      case 'project_status_blocks':
        throw new ConflictException({
          code: 'PROJECT_STATUS_BLOCKS_OPERATION',
          message: 'A situação do projeto não permite esta operação.',
          details: { current_status: result.currentStatus },
        });
      case 'unit_not_found':
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Unidade não encontrada.',
        });
      case 'unit_scope_mismatch':
        throw new ConflictException({
          code: 'PROJECT_UNIT_SCOPE_MISMATCH',
          message:
            'O projeto e a unidade precisam ser do mesmo cliente e da mesma organização.',
          details: { company_unit_id: companyUnitId },
        });
      case 'unit_inactive':
        throw new ConflictException({
          code: 'COMPANY_UNIT_STATUS_BLOCKS_OPERATION',
          message: 'A situação da unidade não permite esta operação.',
          details: { company_unit_id: companyUnitId },
        });
      case 'already_assigned':
        throw new ConflictException({
          code: 'PROJECT_UNIT_ALREADY_ASSIGNED',
          message: 'A unidade já está vinculada ao projeto.',
          details: { company_unit_id: companyUnitId },
        });
    }
  }

  async listProjectUnits(
    projectId: number,
    actor: CompanyActorContext,
  ): Promise<ProjectUnitListResponseDto> {
    const project = await this.findProjectOrFail(projectId);
    this.scope.assertCanAccessOrganization(actor, project.organizationId);
    if (!project.companyId) {
      return { items: [] };
    }
    const items = await this.repository.listProjectUnits(projectId);
    return {
      items: items.map(({ projectUnit, companyUnit }) =>
        ProjectUnitResponseDto.fromEntity(projectUnit, companyUnit),
      ),
    };
  }

  async removeProjectUnit(
    projectId: number,
    unitId: number,
    actor: CompanyActorContext,
  ): Promise<ProjectUnitResponseDto> {
    const project = await this.findProjectOrFail(projectId);
    this.scope.assertCanAccessOrganization(actor, project.organizationId);

    const result = await this.repository.removeProjectUnitWithAudit({
      projectId,
      organizationId: project.organizationId,
      companyUnitId: unitId,
      performedBy: actor.id,
    });
    return this.removedProjectUnitOrThrow(result, unitId);
  }

  private removedProjectUnitOrThrow(
    result: RemoveProjectUnitResult,
    unitId: number,
  ): ProjectUnitResponseDto {
    if (result.kind === 'success') {
      return ProjectUnitResponseDto.fromEntity(
        result.projectUnit,
        result.companyUnit,
      );
    }

    switch (result.kind) {
      case 'project_not_found':
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Projeto não encontrado.',
        });
      case 'project_status_blocks':
        throw new ConflictException({
          code: 'PROJECT_STATUS_BLOCKS_OPERATION',
          message: 'A situação do projeto não permite esta operação.',
          details: { current_status: result.currentStatus },
        });
      case 'assignment_not_found':
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Vínculo da unidade com o projeto não encontrado.',
        });
      case 'already_removed':
        throw new ConflictException({
          code: 'PROJECT_UNIT_ALREADY_REMOVED',
          message: 'O vínculo da unidade com o projeto já foi removido.',
          details: { company_unit_id: unitId },
        });
      case 'unit_not_found':
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Unidade não encontrada.',
        });
      case 'unit_scope_mismatch':
        throw new ConflictException({
          code: 'PROJECT_UNIT_SCOPE_MISMATCH',
          message: 'O projeto e a unidade precisam ser da mesma organização.',
          details: { company_unit_id: unitId },
        });
    }
  }

  async assertCompanyCanReceiveProject(
    organizationId: number,
    companyId: number,
  ): Promise<void> {
    const company = await this.findCompanyOrFail(companyId);
    if (company.organizationId !== organizationId) {
      throw new ConflictException({
        code: 'CONFLICT',
        message:
          'O projeto não pode ser vinculado a cliente de outra organização.',
      });
    }
    if (company.status !== CompanyStatus.ACTIVE) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Não é possível criar projeto para cliente inativo.',
      });
    }
  }

  private async findCompanyOrFail(id: number): Promise<CompanyEntity> {
    const company = await this.repository.findCompanyById(id);
    if (!company) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Cliente não encontrado.',
      });
    }
    return company;
  }

  private async findUnitOrFail(
    companyId: number,
    unitId: number,
  ): Promise<CompanyUnitEntity> {
    const unit = await this.repository.findUnitById(unitId);
    if (!unit || unit.companyId !== companyId) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Unidade não encontrada.',
      });
    }
    return unit;
  }

  private async findProjectOrFail(projectId: number): Promise<ProjectEntity> {
    const project = await this.projects.findOne({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    }
    return project;
  }

  private async assertUniqueDocument(
    organizationId: number,
    document: string,
    excludeId?: number,
  ): Promise<void> {
    const existing = await this.repository.findCompanyByDocument(
      organizationId,
      document,
      excludeId,
    );
    if (existing) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Já existe um cliente com este documento na organização.',
      });
    }
  }

  private normalizeDocument(value: string | null | undefined): string | null {
    const document = value == null ? '' : normalizeCnpj(value);
    if (!document) return null;
    if (!isValidCnpj(document)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message:
          'CNPJ inválido. Confira os 14 caracteres e os dígitos verificadores.',
        details: [{ field: 'document', message: 'CNPJ inválido.' }],
      });
    }
    return document;
  }

  private assertStatusPermission(
    actor: CompanyActorContext,
    before: CompanyStatus,
    after: CompanyStatus,
  ): void {
    if (before === after || actor.systemRoles.includes(UserRole.PLATFORM_ADMIN))
      return;
    const permission =
      after === CompanyStatus.ACTIVE
        ? 'companies:reactivate'
        : 'companies:deactivate';
    if (!actor.permissions?.includes(permission))
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Sem permissão para alterar a situação da empresa.',
      });
  }

  private normalizeContactFields(
    dto: UpdateCompanyDto,
    country: string | null,
  ): void {
    if (dto.country) dto.country = dto.country.trim().toUpperCase();
    if (country?.trim().toUpperCase() !== 'BR') return;
    if (dto.phone?.trim()) {
      if (!isValidBrazilianPhone(dto.phone))
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Telefone inválido. Informe DDD e telefone.',
          details: [
            {
              field: 'phone',
              message: 'Informe DDD e telefone fixo ou celular.',
            },
          ],
        });
      dto.phone = normalizeBrazilianPhone(dto.phone);
    }
    if (dto.zipcode?.trim()) {
      if (!/^\d{5}-?\d{3}$/.test(dto.zipcode.trim()))
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'CEP inválido.',
          details: [
            { field: 'zipcode', message: 'Informe um CEP com 8 dígitos.' },
          ],
        });
      dto.zipcode = dto.zipcode.replace(/\D/g, '');
    }
  }

  private clean(value: string | null | undefined): string | null {
    const cleaned = value?.trim().replace(/\s+/g, ' ') ?? '';
    return cleaned.length > 0 ? cleaned : null;
  }

  private cleanRequired(value: string, field: string): string {
    const cleaned = this.clean(value);
    if (!cleaned || cleaned.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `${field}: campo obrigatório.`,
      });
    }
    return cleaned;
  }

  private change<T extends object>(
    changes: Record<string, { before: unknown; after: unknown }>,
    target: T,
    key: keyof T & string,
    value: unknown,
  ): void {
    const before = target[key];
    if (JSON.stringify(before) === JSON.stringify(value)) {
      return;
    }
    changes[this.toSnake(key)] = { before, after: value };
    (target as Record<string, unknown>)[key] = value;
  }

  private toSnake(value: string): string {
    return value.replace(/[A-Z]/g, (match) => `_${match.toLowerCase()}`);
  }
}
