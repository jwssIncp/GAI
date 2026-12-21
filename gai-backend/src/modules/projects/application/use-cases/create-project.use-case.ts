import { randomBytes } from 'node:crypto';
import { ProjectRegistrationService } from '../services/project-registration.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { DataSource, EntityManager } from 'typeorm';
import { hasAllPermissions } from '../../../auth/application/services/permission-access';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../../../auth/domain/ports/permission-resolver.port';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../../organizations/domain/ports/organization.repository.port';
import { CompaniesService } from '../../../companies/application/services/companies.service';
import { Project } from '../../domain/entities/project';
import { ProjectCodeCollisionError } from '../../domain/errors/project-code-collision.error';
import { ProjectAuditOperation } from '../../domain/enums/project-audit-operation.enum';
import { ProjectStatus } from '../../domain/enums/project-status.enum';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../domain/ports/project.repository.port';
import { CreateProjectDto } from '../dto/create-project.dto';
import { ProjectResponseDto } from '../dto/project-response.dto';
import {
  ProjectActorContext,
  ProjectScopeService,
} from '../services/project-scope.service';

/** Tentativas de gerar um código livre antes de desistir. */
const MAX_CODE_ATTEMPTS = 3;

/** Código do projeto: sempre gerado pelo sistema, nunca informado pelo usuário. */
export function generateProjectCode(): string {
  return `PRJ-${randomBytes(6).toString('hex').toUpperCase()}`;
}

@Injectable()
export class CreateProjectUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly repository: ProjectRepository,
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly organizations: OrganizationRepository,
    private readonly companies: CompaniesService,
    private readonly scope: ProjectScopeService,
    private readonly registration: ProjectRegistrationService,
    private readonly logger: PinoLogger,
    private readonly ds: DataSource,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
  ) {
    this.logger.setContext(CreateProjectUseCase.name);
  }

  async execute(
    dto: CreateProjectDto,
    actor: ProjectActorContext,
    /** Transação aberta por quem chama (ex.: projeto criado junto com o contrato). */
    transaction?: unknown,
  ): Promise<ProjectResponseDto> {
    if (dto.units?.length) {
      if (
        !(await hasAllPermissions(
          actor,
          ['project-units:assign'],
          this.permissions,
        ))
      )
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Permissão específica necessária: project-units:assign',
        });
      // Projeto e unidades numa só transação: ou os dois, ou nenhum.
      if (!transaction)
        return this.ds.transaction((manager) =>
          this.execute(dto, actor, manager),
        );
    }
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
        message: 'Não é possível criar projeto em organização inativa.',
      });
    }
    await this.companies.assertCompanyCanReceiveProject(
      organizationId,
      dto.company_id,
    );

    await this.registration.validateUsers(organizationId, [
      dto.responsible_user_id,
      dto.planning_responsible_user_id,
    ]);
    const now = new Date();
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.createWithCode(
          dto,
          actor,
          organizationId,
          now,
          generateProjectCode(),
          transaction,
        );
      } catch (error) {
        if (!(error instanceof ProjectCodeCollisionError)) throw error;
        this.logger.warn({
          operation: 'CREATE_PROJECT',
          organizationId,
          attempt,
          result: 'CODE_COLLISION',
        });
        if (attempt >= MAX_CODE_ATTEMPTS)
          throw new ConflictException({
            code: 'PROJECT_CODE_GENERATION_FAILED',
            message:
              'Não foi possível gerar o código do projeto. Tente novamente.',
          });
      }
    }
  }

  private async createWithCode(
    dto: CreateProjectDto,
    actor: ProjectActorContext,
    organizationId: number,
    now: Date,
    code: string,
    transaction: unknown,
  ): Promise<ProjectResponseDto> {
    let project: Project;
    try {
      project = new Project({
        id: 0,
        organizationId,
        companyId: dto.company_id,
        name: dto.name.trim(),
        code,
        projectType: dto.project_type ?? null,
        responsibleUserId: dto.responsible_user_id ?? null,
        planningResponsibleUserId: dto.planning_responsible_user_id ?? null,
        planningNotes: dto.planning_notes ?? null,
        openReason: dto.open_reason ?? null,
        description: dto.description?.trim() ?? null,
        status: ProjectStatus.DRAFT,
        startDate: this.parseDate(dto.start_date),
        endDate: this.parseDate(dto.end_date),
        finishedAt: null,
        settings: dto.settings ?? null,
        metadata: dto.metadata ?? null,
        createdById: actor.id,
        updatedById: actor.id,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    } catch (error) {
      throw this.toValidationError(error);
    }

    const saved = await this.repository.saveWithAudit(
      project,
      {
        projectId: 0,
        organizationId,
        operation: ProjectAuditOperation.CREATE,
        performedBy: actor.id,
        changes: {
          name: { before: null, after: project.name },
          organization_id: { before: null, after: organizationId },
          company_id: { before: null, after: dto.company_id },
          status: { before: null, after: project.status },
          code: { before: null, after: project.code },
          project_type: { before: null, after: project.projectType },
          description: { before: null, after: project.description },
          start_date: { before: null, after: dto.start_date ?? null },
          end_date: { before: null, after: dto.end_date ?? null },
          finished_at: { before: null, after: null },
          responsible_user_id: {
            before: null,
            after: project.responsibleUserId,
          },
          planning_responsible_user_id: {
            before: null,
            after: project.planningResponsibleUserId,
          },
          planning_notes: { before: null, after: project.planningNotes },
          open_reason: { before: null, after: project.openReason },
          settings: { before: null, after: project.settings },
          metadata: { before: null, after: project.metadata },
          created_by_id: { before: null, after: actor.id },
          created_at: { before: null, after: now.toISOString() },
        },
      },
      transaction,
    );
    if (dto.units?.length)
      await this.companies.assignUnitsToNewProject(
        saved,
        dto.units,
        actor.id,
        transaction as EntityManager,
      );

    this.logger.info({
      operation: 'CREATE_PROJECT',
      projectId: saved.id,
      organizationId: saved.organizationId,
      result: 'SUCCESS',
    });

    return ProjectResponseDto.fromDomain(saved);
  }

  private parseDate(value: string | null | undefined): Date | null {
    return value ? new Date(`${value}T00:00:00.000Z`) : null;
  }

  private toValidationError(error: unknown): BadRequestException {
    return new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: error instanceof Error ? error.message : 'Projeto inválido.',
    });
  }
}
