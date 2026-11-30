import { randomUUID } from 'crypto';
import {
  assertOperationalActor,
  requireOperationalAssignment,
} from '../../field-agents/application/services/operational-eligibility';
import {
  InventoryReconciliationResponseDto,
  InventoryReconciliationRunResponseDto,
} from './inventory-reconciliation-response.dto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import {
  loadUserNames,
  userNameOf,
} from '../../auth/application/services/user-names';
import { FieldAgentEntity } from '../../field-agents/infrastructure/persistence/field-agent.entity';
import { AssistedClaim } from '../../assisted-reconciliation/assisted.entity';
import {
  STORAGE_SIGNER,
  type StorageSigner,
} from '../../../common/storage/storage-signer.port';
import { UserRole } from '../../auth/domain/enums/user.enums';
import { ProjectFieldAgentStatus } from '../../field-agents/domain/enums/project-field-agent-status.enum';
import { ProjectFieldAgentEntity } from '../../field-agents/infrastructure/persistence/project-field-agent.entity';
import { InventoryAccountingItemEntity } from '../../inventory-accounting-items/infrastructure/persistence/inventory-accounting-item.entity';
import { InventoryItemEntity } from '../../inventory-items/infrastructure/persistence/inventory-item.entity';
import { InventoryItemAuditLogEntity } from '../../inventory-items/infrastructure/persistence/inventory-item-audit-log.entity';
import { InventoryItemStatus } from '../../inventory-items/domain/enums/inventory-item-status.enum';
import { InventoryAccountingItemAuditLogEntity } from '../../inventory-accounting-items/infrastructure/persistence/inventory-accounting-item-audit-log.entity';
import { InventoryAccountingItemStatus } from '../../inventory-accounting-items/domain/enums/inventory-accounting-item-status.enum';
import { InventoryAccountingItemAuditOperation } from '../../inventory-accounting-items/domain/enums/inventory-accounting-item-audit-operation.enum';
import { InventoryItemImageScopeService } from '../../inventory-item-images/application/services/inventory-item-image-scope.service';
import { ProjectEntity } from '../../projects/infrastructure/persistence/project.entity';
import {
  InventoryObservationEvidenceStatus,
  InventoryRoundKind,
  InventoryRoundStatus,
  InventorySessionStatus,
  PlateEvidenceSource,
  ReconciliationStatus,
  ConsolidationDecision,
} from '../domain/inventory-operation.enums';
import {
  AssetValuationEntity,
  InventoryConsolidationEntity,
  InventoryObservationEvidenceEntity,
  InventoryObservationEntity,
  InventoryOperationAuditLogEntity,
  InventoryPlateHistoryEntity,
  InventoryReconciliationEntity,
  InventoryRoundEntity,
  InventorySessionEntity,
} from '../infrastructure/persistence/inventory-operation.entity';
import {
  CancelInventorySessionDto,
  ConfirmObservationEvidenceUploadDto,
  ConsolidateReconciliationDto,
  CreateAssetValuationDto,
  CreateInventoryObservationDto,
  CreateObservationEvidenceUploadDto,
  CreateInventorySessionDto,
  RequestReinventoryDto,
  InventoryOperationListQueryDto,
  InventoryObservationListQueryDto,
  InventoryRoundListQueryDto,
  InventorySessionListQueryDto,
  ReconciliationListQueryDto,
} from './inventory-operation.dto';
import { InventoryOperationPolicy } from './inventory-operation.policy';
import { valuationValues } from './valuation.policy';

export interface InventoryOperationActor {
  id: number;
  systemRoles: UserRole[];
  organizationId: number | null;
}

@Injectable()
export class InventoryOperationsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProjectEntity)
    private readonly projects: Repository<ProjectEntity>,
    @InjectRepository(InventorySessionEntity)
    private readonly sessions: Repository<InventorySessionEntity>,
    @InjectRepository(InventoryRoundEntity)
    private readonly rounds: Repository<InventoryRoundEntity>,
    @InjectRepository(InventoryObservationEntity)
    private readonly observations: Repository<InventoryObservationEntity>,
    @InjectRepository(InventoryObservationEvidenceEntity)
    private readonly observationEvidence: Repository<InventoryObservationEvidenceEntity>,
    @InjectRepository(InventoryReconciliationEntity)
    private readonly reconciliations: Repository<InventoryReconciliationEntity>,
    @InjectRepository(InventoryConsolidationEntity)
    private readonly consolidations: Repository<InventoryConsolidationEntity>,
    @InjectRepository(AssetValuationEntity)
    private readonly valuations: Repository<AssetValuationEntity>,
    @InjectRepository(InventoryPlateHistoryEntity)
    private readonly plateHistory: Repository<InventoryPlateHistoryEntity>,
    @InjectRepository(InventoryItemEntity)
    private readonly items: Repository<InventoryItemEntity>,
    @InjectRepository(InventoryAccountingItemEntity)
    private readonly accountingItems: Repository<InventoryAccountingItemEntity>,
    @InjectRepository(ProjectFieldAgentEntity)
    private readonly assignments: Repository<ProjectFieldAgentEntity>,
    @Inject(STORAGE_SIGNER)
    private readonly storageSigner: StorageSigner,
    private readonly imageScope: InventoryItemImageScopeService,
  ) {}

  async createSession(
    projectId: number,
    dto: CreateInventorySessionDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const entity = await manager.getRepository(InventorySessionEntity).save({
        organizationId: project.organizationId,
        projectId,
        name: dto.name.trim(),
        status: InventorySessionStatus.DRAFT,
        startedAt: null,
        finishedAt: null,
        cancelledAt: null,
        cancellationReason: null,
        createdById: actor.id,
        metadata: dto.metadata ?? null,
      });
      await this.audit(
        manager,
        project.organizationId,
        projectId,
        'inventory_session',
        entity.id,
        'CREATE',
        actor.id,
        { status: InventorySessionStatus.DRAFT },
      );
      return this.sessionResponse(entity);
    });
  }

  async listSessions(
    projectId: number,
    query: InventorySessionListQueryDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    const [items, total] = await this.sessions.findAndCount({
      where: {
        organizationId: project.organizationId,
        projectId,
        ...(query.status
          ? { status: query.status as InventorySessionStatus }
          : {}),
      },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    return this.paginate(
      items.map((item) => this.sessionResponse(item)),
      query,
      total,
    );
  }

  async getSession(
    projectId: number,
    sessionId: number,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, false);
    const session = await this.requireSession(projectId, sessionId);
    const currentRound = await this.rounds.findOne({
      where: {
        organizationId: session.organizationId,
        projectId,
        sessionId,
        status: InventoryRoundStatus.ACTIVE,
      },
      order: { roundNumber: 'DESC', id: 'DESC' },
    });
    return {
      ...this.sessionResponse(session),
      current_round_id: currentRound?.id ?? null,
    };
  }

  async listRounds(
    projectId: number,
    sessionId: number,
    query: InventoryRoundListQueryDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    await this.requireSession(projectId, sessionId);
    const [items, total] = await this.rounds.findAndCount({
      where: {
        organizationId: project.organizationId,
        projectId,
        sessionId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.type ? { kind: query.type } : {}),
      },
      order: { roundNumber: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    // Nome do solicitante, sem exigir leitura de usuários.
    const names = await loadUserNames(
      this.dataSource.manager,
      items.map((item) => item.requestedById),
    );
    return this.paginate(
      items.map((item) => ({
        ...this.roundResponse(item),
        requested_by_name: userNameOf(names, item.requestedById),
      })),
      query,
      total,
    );
  }

  async startSession(
    projectId: number,
    sessionId: number,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(InventorySessionEntity);
      const session = await repo.findOne({
        where: { id: sessionId, projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!session) this.notFound('Sessão de inventário');
      InventoryOperationPolicy.assertCanStart(session.status);
      const now = new Date();
      session.status = InventorySessionStatus.ACTIVE;
      session.startedAt = now;
      await repo.save(session);
      const round = await manager.getRepository(InventoryRoundEntity).save({
        organizationId: session.organizationId,
        projectId,
        sessionId,
        roundNumber: 1,
        kind: InventoryRoundKind.INITIAL,
        inventoryItemId: null,
        reason: null,
        status: InventoryRoundStatus.ACTIVE,
        requestedById: actor.id,
        startedAt: now,
        finishedAt: null,
      });
      await this.audit(
        manager,
        session.organizationId,
        projectId,
        'inventory_session',
        sessionId,
        'START',
        actor.id,
        { round_id: round.id },
      );
      return {
        session: this.sessionResponse(session),
        round: this.roundResponse(round),
      };
    });
  }

  async finishSession(
    projectId: number,
    sessionId: number,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(InventorySessionEntity);
      const session = await sessionRepo.findOne({
        where: { id: sessionId, projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!session) this.notFound('Sessão de inventário');
      const activeRoundCount = await manager
        .getRepository(InventoryRoundEntity)
        .count({
          where: {
            projectId,
            sessionId,
            status: InventoryRoundStatus.ACTIVE,
          },
        });
      InventoryOperationPolicy.assertCanFinishSession(
        session.status,
        activeRoundCount,
      );
      const oldStatus = session.status;
      session.status = InventorySessionStatus.FINISHED;
      session.finishedAt = new Date();
      await sessionRepo.save(session);
      await this.audit(
        manager,
        session.organizationId,
        projectId,
        'inventory_session',
        sessionId,
        'FINISH',
        actor.id,
        {
          old_status: oldStatus,
          new_status: InventorySessionStatus.FINISHED,
        },
      );
      return this.sessionResponse(session);
    });
  }

  async cancelSession(
    projectId: number,
    sessionId: number,
    dto: CancelInventorySessionDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const sessionRepo = manager.getRepository(InventorySessionEntity);
      const session = await sessionRepo.findOne({
        where: { id: sessionId, projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!session) this.notFound('Sessão de inventário');
      InventoryOperationPolicy.assertCanCancelSession(session.status);
      const roundRepo = manager.getRepository(InventoryRoundEntity);
      const activeRounds = await roundRepo.find({
        where: {
          projectId,
          sessionId,
          status: InventoryRoundStatus.ACTIVE,
        },
      });
      const now = new Date();
      for (const round of activeRounds) {
        round.status = InventoryRoundStatus.CANCELLED;
        round.finishedAt = now;
      }
      if (activeRounds.length > 0) await roundRepo.save(activeRounds);
      const oldStatus = session.status;
      session.status = InventorySessionStatus.CANCELLED;
      session.cancelledAt = now;
      session.cancellationReason = dto.reason.trim();
      await sessionRepo.save(session);
      await this.audit(
        manager,
        session.organizationId,
        projectId,
        'inventory_session',
        sessionId,
        'CANCEL',
        actor.id,
        {
          old_status: oldStatus,
          new_status: InventorySessionStatus.CANCELLED,
          reason: session.cancellationReason,
          cancelled_round_ids: activeRounds.map((round) => round.id),
        },
      );
      return this.sessionResponse(session);
    });
  }

  async requestReinventory(
    projectId: number,
    sessionId: number,
    dto: RequestReinventoryDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    await this.requireItem(projectId, dto.inventory_item_id);
    const prior = await this.observations.findOne({
      where: { projectId, sessionId, inventoryItemId: dto.inventory_item_id },
      order: { capturedAt: 'DESC', id: 'DESC' },
    });
    if (!prior)
      throw new ConflictException({
        code: 'REINVENTORY_REQUIRES_PRIOR_OBSERVATION',
        message: 'O reinventário exige uma observação anterior para este item.',
      });
    try {
      return await this.dataSource.transaction(async (manager) => {
        const session = await manager
          .getRepository(InventorySessionEntity)
          .findOne({
            where: { id: sessionId, projectId },
            ...(manager.connection.options.type === 'mysql'
              ? { lock: { mode: 'pessimistic_write' as const } }
              : {}),
          });
        if (!session) this.notFound('Sessão de inventário');
        if (session.status !== InventorySessionStatus.ACTIVE)
          throw new ConflictException({
            code: 'INVENTORY_SESSION_NOT_ACTIVE',
            message: 'A sessão precisa estar ativa.',
          });
        const latest = await manager
          .getRepository(InventoryRoundEntity)
          .findOne({ where: { sessionId }, order: { roundNumber: 'DESC' } });
        const round = await manager.getRepository(InventoryRoundEntity).save({
          organizationId: session.organizationId,
          projectId,
          sessionId,
          roundNumber: (latest?.roundNumber ?? 0) + 1,
          kind: InventoryRoundKind.REINVENTORY,
          inventoryItemId: dto.inventory_item_id,
          reason: dto.reason.trim(),
          status: InventoryRoundStatus.ACTIVE,
          requestedById: actor.id,
          startedAt: new Date(),
          finishedAt: null,
        });
        await this.audit(
          manager,
          session.organizationId,
          projectId,
          'inventory_round',
          round.id,
          'REQUEST_REINVENTORY',
          actor.id,
          { item_id: dto.inventory_item_id, reason: round.reason },
        );
        return this.roundResponse(round);
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      throw new ConflictException({
        code: 'INVENTORY_ROUND_CONCURRENT_MODIFICATION',
        message:
          'Outra operação criou uma rodada ao mesmo tempo. Tente novamente.',
      });
    }
  }

  async recordObservation(
    projectId: number,
    sessionId: number,
    roundId: number,
    dto: CreateInventoryObservationDto,
    actor: InventoryOperationActor,
  ) {
    assertOperationalActor(actor);
    const project = await this.getProject(projectId, actor, true);
    const item = await this.requireItem(projectId, dto.inventory_item_id);
    if (dto.idempotency_key) {
      const existing = await this.observations.findOne({
        where: {
          organizationId: project.organizationId,
          idempotencyKey: dto.idempotency_key,
        },
      });
      if (existing) {
        if (
          existing.projectId !== projectId ||
          existing.sessionId !== sessionId ||
          existing.roundId !== roundId
        )
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'A chave desta tentativa já pertence a outra operação.',
          });
        return this.observationResponse(existing);
      }
    }
    const [session, round, assignment] = await Promise.all([
      this.requireSession(projectId, sessionId),
      this.rounds.findOne({ where: { id: roundId, projectId, sessionId } }),
      this.assignments.findOne({
        where: {
          organizationId: project.organizationId,
          projectId,
          fieldAgentId: dto.field_agent_id,
          status: ProjectFieldAgentStatus.ACTIVE,
        },
      }),
    ]);
    if (!round) this.notFound('Rodada de inventário');
    if (!assignment)
      throw new ConflictException({
        code: 'FIELD_AGENT_NOT_ASSIGNED',
        message: 'O inventariante precisa ter um vínculo ativo com o projeto.',
      });
    InventoryOperationPolicy.assertCanReceiveObservation(
      session.status,
      round.status,
      round.kind,
      round.inventoryItemId,
      item.id,
    );
    const roundObservation = await this.observations.findOne({
      where: { projectId, sessionId, roundId, inventoryItemId: item.id },
    });
    if (roundObservation) {
      throw new ConflictException({
        code: 'OBSERVATION_ALREADY_RECORDED',
        message: 'Este item já possui uma observação nesta rodada.',
      });
    }
    const prior = await this.observations.findOne({
      where: { projectId, sessionId, inventoryItemId: item.id },
      order: { capturedAt: 'DESC', id: 'DESC' },
    });
    const observedPlate = InventoryOperationPolicy.normalizePlate(
      dto.observed_plate,
    );
    const masterPlate = InventoryOperationPolicy.normalizePlate(
      item.newPlate ?? item.oldPlate,
    );
    try {
      return await this.dataSource.transaction(async (manager) => {
        await requireOperationalAssignment(
          manager,
          project.organizationId,
          projectId,
          dto.field_agent_id,
          actor,
        );
        const observation = await manager
          .getRepository(InventoryObservationEntity)
          .save({
            organizationId: project.organizationId,
            projectId,
            sessionId,
            roundId,
            inventoryItemId: item.id,
            fieldAgentId: dto.field_agent_id,
            priorObservationId: prior?.id ?? null,
            idempotencyKey: dto.idempotency_key ?? null,
            result: dto.result,
            observedPlate,
            observedSerialNumber: this.clean(dto.observed_serial_number),
            unitText: this.clean(dto.unit_text),
            sectorText: this.clean(dto.sector_text),
            locationText: this.clean(dto.location_text),
            notes: this.clean(dto.notes),
            capturedAt: dto.captured_at
              ? new Date(dto.captured_at)
              : new Date(),
            receivedAt: new Date(),
            createdById: actor.id,
          });
        if (observedPlate) {
          await manager.getRepository(InventoryPlateHistoryEntity).save({
            organizationId: project.organizationId,
            projectId,
            inventoryItemId: item.id,
            observationId: observation.id,
            previousPlate: masterPlate,
            observedPlate,
            source: PlateEvidenceSource.FIELD,
            recordedById: actor.id,
          });
        }
        await this.audit(
          manager,
          project.organizationId,
          projectId,
          'inventory_observation',
          observation.id,
          'RECORD',
          actor.id,
          {
            result: dto.result,
            prior_observation_id: prior?.id ?? null,
            master_plate: masterPlate,
            observed_plate: observedPlate,
          },
        );
        return this.observationResponse(observation);
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      if (dto.idempotency_key) {
        const existing = await this.observations.findOne({
          where: {
            organizationId: project.organizationId,
            idempotencyKey: dto.idempotency_key,
          },
        });
        if (
          existing &&
          existing.projectId === projectId &&
          existing.sessionId === sessionId &&
          existing.roundId === roundId
        )
          return this.observationResponse(existing);
        if (existing)
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'A chave desta tentativa já pertence a outra operação.',
          });
      }
      if (
        await this.observations.findOne({
          where: { projectId, sessionId, roundId, inventoryItemId: item.id },
        })
      )
        throw new ConflictException({
          code: 'OBSERVATION_ALREADY_RECORDED',
          message: 'Este item já possui uma observação nesta rodada.',
        });
      throw new ConflictException({
        code: 'INVENTORY_OBSERVATION_CONFLICT',
        message:
          'A observação entrou em conflito com outra operação. Tente novamente.',
      });
    }
  }

  async listObservations(
    projectId: number,
    sessionId: number,
    query: InventoryObservationListQueryDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    await this.requireSession(projectId, sessionId);
    const [items, total] = await this.observations.findAndCount({
      where: {
        projectId,
        sessionId,
        ...(query.round_id ? { roundId: query.round_id } : {}),
        ...(query.inventory_item_id
          ? { inventoryItemId: query.inventory_item_id }
          : {}),
        ...(query.field_agent_id ? { fieldAgentId: query.field_agent_id } : {}),
      },
      order: { capturedAt: 'ASC', id: 'ASC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    // Nome do inventariante numa consulta só, sem exigir leitura de inventariantes.
    const agentName = await this.fieldAgentNames(
      project.organizationId,
      items.map((item) => item.fieldAgentId),
    );
    return this.paginate(
      items.map((item) => ({
        ...this.observationResponse(item),
        field_agent_name: agentName.get(Number(item.fieldAgentId)) ?? null,
      })),
      query,
      total,
    );
  }

  async createEvidenceUploadUrl(
    projectId: number,
    sessionId: number,
    roundId: number,
    observationId: number,
    dto: CreateObservationEvidenceUploadDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, true);
    const session = await this.requireSession(projectId, sessionId);
    this.assertSessionAcceptsEvidence(session);
    await this.requireObservation(projectId, sessionId, roundId, observationId);
    this.imageScope.assertMimeType(dto.mime_type);
    this.imageScope.assertSize(dto.size_bytes);
    const originalName = this.imageScope.cleanText(dto.original_name);
    if (!originalName)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Informe o nome do arquivo.',
      });
    const storageKey = this.observationEvidenceStorageKey(
      project.organizationId,
      projectId,
      sessionId,
      observationId,
      originalName,
    );
    const signed = await this.storageSigner.createUploadUrl({
      bucket: this.imageScope.storageBucket(),
      path: storageKey,
      mimeType: dto.mime_type.toLowerCase(),
      expiresInSeconds: this.imageScope.presignedUrlTtlSeconds(),
      sizeBytes: dto.size_bytes,
      checksum: dto.checksum,
    });

    const evidence = await this.dataSource.transaction(async (manager) => {
      const saved = await manager
        .getRepository(InventoryObservationEvidenceEntity)
        .save({
          organizationId: project.organizationId,
          projectId,
          sessionId,
          roundId,
          observationId,
          storageProvider: this.imageScope.storageProvider(),
          bucket: this.imageScope.storageBucket(),
          storageKey,
          originalName,
          mimeType: dto.mime_type.toLowerCase(),
          sizeBytes: dto.size_bytes,
          checksum: this.imageScope.cleanText(dto.checksum),
          status: InventoryObservationEvidenceStatus.PENDING_UPLOAD,
          createdById: actor.id,
          confirmedAt: null,
        });
      await this.audit(
        manager,
        project.organizationId,
        projectId,
        'inventory_observation_evidence',
        saved.id,
        'CREATE_UPLOAD_URL',
        actor.id,
        {
          session_id: sessionId,
          round_id: roundId,
          observation_id: observationId,
          mime_type: saved.mimeType,
          size_bytes: saved.sizeBytes,
        },
      );
      return saved;
    });
    return {
      evidence: this.evidenceResponse(evidence),
      upload_url: signed.url,
      expires_in_seconds: signed.expiresInSeconds,
    };
  }

  async confirmEvidenceUpload(
    projectId: number,
    sessionId: number,
    roundId: number,
    observationId: number,
    evidenceId: number,
    dto: ConfirmObservationEvidenceUploadDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    const session = await this.requireSession(projectId, sessionId);
    this.assertSessionAcceptsEvidence(session);
    await this.requireObservation(projectId, sessionId, roundId, observationId);
    if (dto.size_bytes != null) this.imageScope.assertSize(dto.size_bytes);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(InventoryObservationEvidenceEntity);
      const evidence = await repo.findOne({
        where: {
          id: evidenceId,
          organizationId: session.organizationId,
          projectId,
          sessionId,
          roundId,
          observationId,
        },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!evidence) this.notFound('Evidência da observação');
      if (evidence.status === InventoryObservationEvidenceStatus.UPLOADED)
        return this.evidenceResponse(evidence);
      const verified = await this.storageSigner.verifyUpload({
        bucket: evidence.bucket,
        path: evidence.storageKey,
        mimeType: evidence.mimeType,
        sizeBytes: Number(evidence.sizeBytes),
        checksum: evidence.checksum,
        createdAt: evidence.createdAt,
        expiresInSeconds: this.imageScope.presignedUrlTtlSeconds(),
        assertion: { sizeBytes: dto.size_bytes, checksum: dto.checksum },
      });
      const before = {
        status: evidence.status,
        checksum: evidence.checksum,
        size_bytes: evidence.sizeBytes,
      };
      evidence.status = InventoryObservationEvidenceStatus.UPLOADED;
      evidence.checksum = verified.checksum;
      evidence.sizeBytes = verified.sizeBytes;
      evidence.confirmedAt = new Date();
      await repo.save(evidence);
      await this.audit(
        manager,
        evidence.organizationId,
        projectId,
        'inventory_observation_evidence',
        evidenceId,
        'CONFIRM_UPLOAD',
        actor.id,
        {
          before,
          after: {
            status: evidence.status,
            checksum: evidence.checksum,
            size_bytes: evidence.sizeBytes,
          },
        },
      );
      return this.evidenceResponse(evidence);
    });
  }

  async listObservationEvidence(
    projectId: number,
    sessionId: number,
    roundId: number,
    observationId: number,
    query: InventoryOperationListQueryDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    await this.requireObservation(projectId, sessionId, roundId, observationId);
    const [items, total] = await this.observationEvidence.findAndCount({
      where: {
        organizationId: project.organizationId,
        projectId,
        sessionId,
        roundId,
        observationId,
      },
      order: { createdAt: 'ASC', id: 'ASC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    const names = await loadUserNames(
      this.dataSource.manager,
      items.map((item) => item.createdById),
    );
    return this.paginate(
      items.map((item) => ({
        ...this.evidenceResponse(item),
        created_by_name: userNameOf(names, item.createdById),
      })),
      query,
      total,
    );
  }

  async createEvidenceDownloadUrl(
    projectId: number,
    sessionId: number,
    roundId: number,
    observationId: number,
    evidenceId: number,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    await this.requireObservation(projectId, sessionId, roundId, observationId);
    const evidence = await this.observationEvidence.findOne({
      where: {
        id: evidenceId,
        organizationId: project.organizationId,
        projectId,
        sessionId,
        roundId,
        observationId,
      },
    });
    if (!evidence) this.notFound('Evidência da observação');
    if (evidence.status !== InventoryObservationEvidenceStatus.UPLOADED)
      throw new ConflictException({
        code: 'OBSERVATION_EVIDENCE_NOT_UPLOADED',
        message: 'Só evidências com upload confirmado podem ser baixadas.',
      });
    const signed = await this.storageSigner.createDownloadUrl({
      bucket: evidence.bucket,
      path: evidence.storageKey,
      mimeType: evidence.mimeType,
      expiresInSeconds: this.imageScope.presignedUrlTtlSeconds(),
      sizeBytes: Number(evidence.sizeBytes),
      checksum: evidence.checksum,
    });
    return {
      evidence: this.evidenceResponse(evidence),
      download_url: signed.url,
      expires_in_seconds: signed.expiresInSeconds,
    };
  }

  async finishRound(
    projectId: number,
    sessionId: number,
    roundId: number,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(InventoryRoundEntity);
      const round = await repo.findOne({
        where: { id: roundId, projectId, sessionId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!round) this.notFound('Rodada de inventário');
      if (round.status !== InventoryRoundStatus.ACTIVE)
        throw new ConflictException({
          code: 'INVENTORY_ROUND_NOT_ACTIVE',
          message: 'Só rodadas ativas podem ser finalizadas.',
        });
      round.status = InventoryRoundStatus.FINISHED;
      round.finishedAt = new Date();
      await repo.save(round);
      await this.audit(
        manager,
        round.organizationId,
        projectId,
        'inventory_round',
        roundId,
        'FINISH',
        actor.id,
        { status: InventoryRoundStatus.FINISHED },
      );
      return this.roundResponse(round);
    });
  }

  async reconcile(
    projectId: number,
    sessionId: number,
    actor: InventoryOperationActor,
  ): Promise<InventoryReconciliationRunResponseDto> {
    const project = await this.getProject(projectId, actor, true);
    await this.requireSession(projectId, sessionId);
    const observations = await this.observations.find({
      where: { projectId, sessionId },
      order: { capturedAt: 'DESC', id: 'DESC' },
    });
    const latest = new Map<number, InventoryObservationEntity>();
    for (const observation of observations)
      if (!latest.has(observation.inventoryItemId))
        latest.set(observation.inventoryItemId, observation);
    if (latest.size === 0)
      throw new ConflictException({
        code: 'RECONCILIATION_REQUIRES_OBSERVATIONS',
        message:
          'Registre ao menos uma observação antes de executar a conciliação.',
      });
    const accounting = await this.accountingItems.find({
      where: {
        organizationId: project.organizationId,
        projectId,
        deletedAt: IsNull(),
      },
    });
    const byPlate = new Map<string, InventoryAccountingItemEntity[]>();
    for (const row of accounting) {
      const plate = InventoryOperationPolicy.normalizePlate(
        row.newInventoryPlate ?? row.plate,
      );
      if (!plate) continue;
      byPlate.set(plate, [...(byPlate.get(plate) ?? []), row]);
    }
    const physicalCounts = new Map<string, number>();
    for (const row of latest.values())
      if (row.observedPlate)
        physicalCounts.set(
          row.observedPlate,
          (physicalCounts.get(row.observedPlate) ?? 0) + 1,
        );
    return this.dataSource.transaction(async (manager) => {
      await manager.getRepository(InventorySessionEntity).findOne({
        where: { id: sessionId, projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      const max = await manager
        .getRepository(InventoryReconciliationEntity)
        .createQueryBuilder('r')
        .select('MAX(r.runNumber)', 'max')
        .where('r.sessionId = :sessionId', { sessionId })
        .getRawOne<{ max: string | null }>();
      const runNumber = Number(max?.max ?? 0) + 1;
      const rows: InventoryReconciliationEntity[] = [];
      const matchedAccounting = new Set<number>();
      for (const observation of latest.values()) {
        const matches = observation.observedPlate
          ? (byPlate.get(observation.observedPlate) ?? [])
          : [];
        let status = ReconciliationStatus.PHYSICAL_SURPLUS;
        if (
          observation.observedPlate &&
          (physicalCounts.get(observation.observedPlate) ?? 0) > 1
        )
          status = ReconciliationStatus.DUPLICATE;
        else if (matches.length > 1) status = ReconciliationStatus.DUPLICATE;
        else if (matches.length === 1) status = ReconciliationStatus.MATCHED;
        const accountingItem = matches[0] ?? null;
        if (accountingItem) matchedAccounting.add(accountingItem.id);
        rows.push(
          manager.getRepository(InventoryReconciliationEntity).create({
            organizationId: project.organizationId,
            projectId,
            sessionId,
            runNumber,
            inventoryItemId: observation.inventoryItemId,
            observationId: observation.id,
            accountingItemId: accountingItem?.id ?? null,
            status,
            physicalPlate: observation.observedPlate,
            accountingPlate: accountingItem
              ? InventoryOperationPolicy.normalizePlate(
                  accountingItem.newInventoryPlate ?? accountingItem.plate,
                )
              : null,
            evidence: {
              observation_result: observation.result,
              accounting_match_count: matches.length,
            },
            createdById: actor.id,
          }),
        );
      }
      for (const row of accounting)
        if (!matchedAccounting.has(row.id))
          rows.push(
            manager.getRepository(InventoryReconciliationEntity).create({
              organizationId: project.organizationId,
              projectId,
              sessionId,
              runNumber,
              inventoryItemId: null,
              observationId: null,
              accountingItemId: row.id,
              status: ReconciliationStatus.ACCOUNTING_SURPLUS,
              physicalPlate: null,
              accountingPlate: InventoryOperationPolicy.normalizePlate(
                row.newInventoryPlate ?? row.plate,
              ),
              evidence: { reason: 'no_latest_physical_observation' },
              createdById: actor.id,
            }),
          );
      const saved = await manager
        .getRepository(InventoryReconciliationEntity)
        .save(rows);
      await this.audit(
        manager,
        project.organizationId,
        projectId,
        'inventory_reconciliation_run',
        null,
        'CREATE',
        actor.id,
        { session_id: sessionId, run_number: runNumber, records: saved.length },
      );
      return {
        run_number: runNumber,
        records: saved.map((row) => this.reconciliationResponse(row)),
      };
    });
  }

  async listReconciliations(
    projectId: number,
    sessionId: number,
    query: ReconciliationListQueryDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, false);
    await this.requireSession(projectId, sessionId);
    const [items, total] = await this.reconciliations.findAndCount({
      where: {
        projectId,
        sessionId,
        ...(query.run_number ? { runNumber: query.run_number } : {}),
        ...(query.status
          ? { status: query.status as ReconciliationStatus }
          : {}),
      },
      order: { runNumber: 'DESC', id: 'ASC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    return this.paginate(
      items.map((row) => this.reconciliationResponse(row)),
      query,
      total,
    );
  }

  async consolidate(
    projectId: number,
    sessionId: number,
    reconciliationId: number,
    dto: ConsolidateReconciliationDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, true);
    const reconciliation = await this.reconciliations.findOne({
      where: { id: reconciliationId, projectId, sessionId },
    });
    if (!reconciliation) this.notFound('Conciliação');
    if (reconciliation.status === ReconciliationStatus.DUPLICATE)
      throw new ConflictException({
        code: 'DUPLICATE_BLOCKS_CONSOLIDATION',
        message: 'Resolva a duplicidade antes de consolidar.',
      });
    try {
      return await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(ProjectEntity).findOne({
          where: { id: projectId },
          ...(manager.connection.options.type === 'mysql'
            ? { lock: { mode: 'pessimistic_write' as const } }
            : {}),
        });
        return this.recordConsolidation(
          manager,
          project,
          reconciliation,
          dto,
          actor,
        );
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      throw new ConflictException({
        code: 'RECONCILIATION_ALREADY_CONSOLIDATED',
        message: 'Esta conciliação já foi consolidada.',
      });
    }
  }

  /** Shared atomic consolidation path preserves duplicate and snapshot locks. */
  async recordConsolidation(
    manager: EntityManager,
    project: ProjectEntity,
    reconciliation: InventoryReconciliationEntity,
    dto: ConsolidateReconciliationDto,
    actor: InventoryOperationActor,
  ) {
    const { projectId, sessionId, id: reconciliationId } = reconciliation;
    if (reconciliation.status === ReconciliationStatus.DUPLICATE)
      throw new ConflictException({
        code: 'DUPLICATE_BLOCKS_CONSOLIDATION',
        message: 'Resolva a duplicidade antes de consolidar.',
      });
    const claim = await manager.getRepository(AssistedClaim).findOne({
      where: [
        ...(reconciliation.inventoryItemId
          ? [{ projectId, inventoryItemId: reconciliation.inventoryItemId }]
          : []),
        ...(reconciliation.accountingItemId
          ? [{ projectId, accountingItemId: reconciliation.accountingItemId }]
          : []),
      ],
    });
    if (
      claim &&
      reconciliation.evidence.assisted_candidate_id !== claim.candidateId
    )
      throw new ConflictException({
        code: 'ASSISTED_CLAIM_CONFLICT',
        message:
          'Esta origem já está reservada por uma decisão assistida aprovada.',
      });
    if (
      await manager
        .getRepository(InventoryConsolidationEntity)
        .findOne({ where: { reconciliationId } })
    )
      throw new ConflictException({
        code: 'RECONCILIATION_ALREADY_CONSOLIDATED',
        message: 'Esta conciliação já foi consolidada.',
      });
    // Um mesmo bem (físico ou contábil) só entra em uma consolidação aceita
    // ou corrigida no projeto, mesmo que a conciliação seja rodada de novo.
    if (
      dto.decision !== ConsolidationDecision.REJECTED &&
      (reconciliation.inventoryItemId || reconciliation.accountingItemId)
    ) {
      const qb = manager
        .getRepository(InventoryConsolidationEntity)
        .createQueryBuilder('c')
        .innerJoin(
          InventoryReconciliationEntity,
          'r',
          'r.id = c.reconciliationId',
        )
        .where('c.projectId = :projectId', { projectId })
        .andWhere('c.decision <> :rejected', {
          rejected: ConsolidationDecision.REJECTED,
        });
      const sameItem: string[] = [];
      if (reconciliation.inventoryItemId)
        sameItem.push('c.inventoryItemId = :inventoryItemId');
      if (reconciliation.accountingItemId)
        sameItem.push('r.accountingItemId = :accountingItemId');
      qb.andWhere(`(${sameItem.join(' OR ')})`, {
        inventoryItemId: reconciliation.inventoryItemId,
        accountingItemId: reconciliation.accountingItemId,
      });
      if (await qb.getExists())
        throw new ConflictException({
          code: 'ITEM_ALREADY_CONSOLIDATED',
          message:
            'Este bem já faz parte de outra consolidação aceita neste projeto.',
        });
    }
    const entity = await manager
      .getRepository(InventoryConsolidationEntity)
      .save({
        organizationId: project.organizationId,
        projectId,
        sessionId,
        reconciliationId,
        inventoryItemId: reconciliation.inventoryItemId,
        decision: dto.decision,
        notes: this.clean(dto.notes),
        evidenceSnapshot: {
          ...this.reconciliationResponse(reconciliation),
        },
        decidedById: actor.id,
        decidedAt: new Date(),
      });
    await this.audit(
      manager,
      project.organizationId,
      projectId,
      'inventory_consolidation',
      entity.id,
      'CREATE',
      actor.id,
      { reconciliation_id: reconciliationId, decision: dto.decision },
    );
    await this.markAccountingItemMatched(
      manager,
      project,
      reconciliation,
      dto.decision,
      actor,
    );
    return this.consolidationResponse(entity);
  }

  async createValuation(
    projectId: number,
    itemId: number,
    dto: CreateAssetValuationDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, true);
    return this.dataSource.transaction(async (manager) => {
      const project = await manager.getRepository(ProjectEntity).findOne({
        where: { id: projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!project) this.notFound('Projeto');
      const item = await manager.getRepository(InventoryItemEntity).findOne({
        where: {
          id: itemId,
          projectId,
          organizationId: project.organizationId,
        },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      if (!item) this.notFound('Item inventariado');
      return this.valuationResponse(
        await this.recordValuation(manager, project, item, dto, actor),
      );
    });
  }
  async recordValuation(
    manager: EntityManager,
    project: ProjectEntity,
    item: InventoryItemEntity,
    dto: CreateAssetValuationDto,
    actor: InventoryOperationActor,
    batchId: number | null = null,
  ) {
    if (
      ['inactive', 'finished', 'cancelled', 'archived'].includes(project.status)
    )
      throw new ConflictException({
        code: 'PROJECT_STATUS_BLOCKS_OPERATION',
        message: 'O status do projeto bloqueia esta operação.',
      });
    if (
      item.projectId !== project.id ||
      item.organizationId !== project.organizationId ||
      item.deletedAt ||
      ['inactive', 'removed'].includes(item.status)
    )
      throw new ConflictException({
        code: 'VALUATION_ITEM_INVALID',
        message: 'Item inativo, removido ou fora do projeto.',
      });
    const entity = await manager.getRepository(AssetValuationEntity).save({
      organizationId: project.organizationId,
      projectId: project.id,
      inventoryItemId: item.id,
      ...valuationValues(dto),
      responsibleById: actor.id,
      batchOperationId: batchId,
      createdAt: new Date(),
    });
    await this.audit(
      manager,
      project.organizationId,
      project.id,
      'asset_valuation',
      entity.id,
      'CREATE',
      actor.id,
      {
        item_id: item.id,
        source: entity.source,
        new_value: entity.newValue,
        used_value: entity.usedValue,
        batch_operation_id: batchId,
      },
    );
    await this.applyValuationToItem(manager, item, entity, actor);
    return entity;
  }

  /**
   * A avaliação é a fonte do valor do bem: grava valor novo e usado no item (só os
   * informados) e marca como avaliado o item que ainda estava pendente. Situações
   * de problema (divergente, não encontrado, duplicado) não são apagadas pela
   * avaliação. A fonte e a data ficam na avaliação, que é o histórico do item.
   */
  private async applyValuationToItem(
    manager: EntityManager,
    item: InventoryItemEntity,
    valuation: AssetValuationEntity,
    actor: InventoryOperationActor,
  ) {
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    const money = (value: string | null) =>
      value == null ? null : Number(value).toFixed(2);
    if (
      valuation.newValue != null &&
      money(item.newValue) !== money(valuation.newValue)
    ) {
      changes.new_value = { before: item.newValue, after: valuation.newValue };
      item.newValue = valuation.newValue;
    }
    if (
      valuation.usedValue != null &&
      money(item.usedValue) !== money(valuation.usedValue)
    ) {
      changes.used_value = {
        before: item.usedValue,
        after: valuation.usedValue,
      };
      item.usedValue = valuation.usedValue;
    }
    if (item.status === InventoryItemStatus.PENDING) {
      changes.status = {
        before: item.status,
        after: InventoryItemStatus.EVALUATED,
      };
      item.status = InventoryItemStatus.EVALUATED;
    }
    if (!Object.keys(changes).length) return;
    item.updatedById = actor.id;
    await manager.getRepository(InventoryItemEntity).save(item);
    await manager.getRepository(InventoryItemAuditLogEntity).save({
      inventoryItemId: item.id,
      organizationId: item.organizationId,
      projectId: item.projectId,
      operation: 'VALUATION',
      performedBy: actor.id,
      changes: {
        ...changes,
        asset_valuation_id: { before: null, after: valuation.id },
      },
    });
  }

  /**
   * Consolidar um par físico × contábil (aceito ou corrigido) marca o item contábil
   * como conciliado, para o painel contar certo e a sobra contábil não poder ser
   * classificada num item que já tem par. Rejeição e sobras não mudam nada.
   */
  private async markAccountingItemMatched(
    manager: EntityManager,
    project: ProjectEntity,
    reconciliation: InventoryReconciliationEntity,
    decision: ConsolidationDecision,
    actor: InventoryOperationActor,
  ) {
    if (
      decision === ConsolidationDecision.REJECTED ||
      !reconciliation.inventoryItemId ||
      !reconciliation.accountingItemId ||
      ![
        ReconciliationStatus.MATCHED,
        ReconciliationStatus.PLATE_DIVERGENCE,
      ].includes(reconciliation.status)
    )
      return;
    const repository = manager.getRepository(InventoryAccountingItemEntity);
    const accounting = await repository.findOne({
      where: {
        id: reconciliation.accountingItemId,
        projectId: project.id,
        organizationId: project.organizationId,
      },
    });
    if (
      !accounting ||
      accounting.status === InventoryAccountingItemStatus.MATCHED ||
      accounting.status === InventoryAccountingItemStatus.INACTIVE
    )
      return;
    const before = accounting.status;
    accounting.status = InventoryAccountingItemStatus.MATCHED;
    await repository.save(accounting);
    await manager.getRepository(InventoryAccountingItemAuditLogEntity).save({
      inventoryAccountingItemId: accounting.id,
      organizationId: project.organizationId,
      projectId: project.id,
      operation: InventoryAccountingItemAuditOperation.UPDATE,
      performedBy: actor.id,
      changes: {
        status: { before, after: InventoryAccountingItemStatus.MATCHED },
        reconciliation_id: { before: null, after: reconciliation.id },
      },
    });
  }

  async listValuations(
    projectId: number,
    itemId: number,
    query: InventoryOperationListQueryDto,
    actor: InventoryOperationActor,
  ) {
    await this.getProject(projectId, actor, false);
    await this.requireItem(projectId, itemId);
    const [items, total] = await this.valuations.findAndCount({
      where: { projectId, inventoryItemId: itemId },
      order: { valuationDate: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
    });
    const names = await loadUserNames(
      this.dataSource.manager,
      items.map((row) => row.responsibleById),
    );
    return this.paginate(
      items.map((row) => ({
        ...this.valuationResponse(row),
        responsible_by_name: userNameOf(names, row.responsibleById),
      })),
      query,
      total,
    );
  }

  async listPlateHistory(
    projectId: number,
    itemId: number,
    query: InventoryOperationListQueryDto,
    actor: InventoryOperationActor,
  ) {
    const project = await this.getProject(projectId, actor, false);
    await this.requireItem(projectId, itemId);
    const total = await this.plateHistory.count({
      where: {
        organizationId: project.organizationId,
        projectId,
        inventoryItemId: itemId,
      },
    });
    const items = await this.plateHistory
      .createQueryBuilder('plate')
      .leftJoin(
        InventoryObservationEntity,
        'observation',
        'observation.id = plate.observation_id AND observation.project_id = :projectId',
        { projectId },
      )
      .leftJoin(
        InventoryRoundEntity,
        'round',
        'round.id = observation.round_id AND round.project_id = :projectId',
        { projectId },
      )
      .select('plate.id', 'id')
      .addSelect('plate.inventory_item_id', 'inventory_item_id')
      .addSelect('plate.observation_id', 'observation_id')
      .addSelect('plate.previous_plate', 'previous_plate')
      .addSelect('plate.observed_plate', 'observed_plate')
      .addSelect('plate.source', 'source')
      .addSelect('plate.recorded_by_id', 'recorded_by_id')
      .addSelect('plate.created_at', 'created_at')
      .addSelect('observation.session_id', 'session_id')
      .addSelect('observation.round_id', 'round_id')
      .addSelect('round.round_number', 'round_number')
      .addSelect('observation.captured_at', 'captured_at')
      .addSelect('observation.field_agent_id', 'field_agent_id')
      .where('plate.organization_id = :organizationId', {
        organizationId: project.organizationId,
      })
      .andWhere('plate.project_id = :projectId', { projectId })
      .andWhere('plate.inventory_item_id = :itemId', { itemId })
      .orderBy('plate.created_at', 'ASC')
      .addOrderBy('plate.id', 'ASC')
      .offset((query.page - 1) * query.page_size)
      .limit(query.page_size)
      .getRawMany<Record<string, unknown>>();
    // Nomes de quem registrou e do inventariante, em lote e sem exigir leitura
    // de usuários ou inventariantes.
    const names = await loadUserNames(
      this.dataSource.manager,
      items.map((row) => row.recorded_by_id as number | null),
    );
    const agentNames = await this.fieldAgentNames(
      project.organizationId,
      items.map((row) => row.field_agent_id as number | null),
    );
    return this.paginate(
      items.map((row) => ({
        ...row,
        recorded_by_name: userNameOf(
          names,
          row.recorded_by_id as number | null,
        ),
        field_agent_name:
          row.field_agent_id == null
            ? null
            : (agentNames.get(Number(row.field_agent_id)) ?? null),
      })),
      query,
      total,
    );
  }

  /** Nomes de inventariantes (inclusive excluídos, para o histórico), em lote. */
  private async fieldAgentNames(
    organizationId: number,
    ids: Array<number | null | undefined>,
  ) {
    const unique = [
      ...new Set(ids.filter((id) => id != null).map((id) => Number(id))),
    ];
    if (!unique.length) return new Map<number, string>();
    const agents = await this.dataSource.manager.find(FieldAgentEntity, {
      where: { id: In(unique), organizationId },
      select: { id: true, name: true },
      withDeleted: true,
    });
    return new Map(agents.map((a) => [Number(a.id), a.name]));
  }

  private async getProject(
    projectId: number,
    actor: InventoryOperationActor,
    mutation: boolean,
  ) {
    const project = await this.projects.findOne({ where: { id: projectId } });
    if (!project) this.notFound('Projeto');
    if (
      !actor.systemRoles.includes(UserRole.PLATFORM_ADMIN) &&
      actor.organizationId !== project.organizationId
    )
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Permissão insuficiente.',
      });
    if (
      mutation &&
      ['inactive', 'finished', 'cancelled', 'archived'].includes(project.status)
    )
      throw new ConflictException({
        code: 'PROJECT_STATUS_BLOCKS_OPERATION',
        message: 'O status do projeto bloqueia esta operação.',
      });
    return project;
  }

  private async requireSession(projectId: number, id: number) {
    const entity = await this.sessions.findOne({ where: { id, projectId } });
    if (!entity) this.notFound('Sessão de inventário');
    return entity;
  }
  private async requireObservation(
    projectId: number,
    sessionId: number,
    roundId: number,
    observationId: number,
  ) {
    const entity = await this.observations.findOne({
      where: {
        id: observationId,
        projectId,
        sessionId,
        roundId,
      },
    });
    if (!entity) this.notFound('Observação de inventário');
    return entity;
  }
  private assertSessionAcceptsEvidence(session: InventorySessionEntity) {
    if (session.status !== InventorySessionStatus.ACTIVE)
      throw new ConflictException({
        code: 'INVENTORY_SESSION_NOT_ACTIVE',
        message: 'Só é possível adicionar evidências com a sessão ativa.',
      });
  }
  private observationEvidenceStorageKey(
    organizationId: number,
    projectId: number,
    sessionId: number,
    observationId: number,
    originalName: string,
  ) {
    const safeName =
      originalName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120) || 'evidence';
    return [
      `organizations/${organizationId}`,
      `projects/${projectId}`,
      `inventory-sessions/${sessionId}`,
      `observations/${observationId}`,
      `evidence/${randomUUID()}-${safeName}`,
    ].join('/');
  }
  private async requireItem(projectId: number, id: number) {
    const entity = await this.items.findOne({ where: { id, projectId } });
    if (!entity) this.notFound('Item inventariado');
    return entity;
  }
  private notFound(resource: string): never {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: `${resource} não encontrado(a).`,
    });
  }
  private clean(value: string | null | undefined) {
    const clean = value?.trim();
    return clean ? clean : null;
  }
  private isUniqueViolation(error: unknown): boolean {
    const value = error as {
      code?: string;
      errno?: number;
      driverError?: { code?: string; errno?: number };
    };
    return (
      value.code === 'ER_DUP_ENTRY' ||
      value.code === 'SQLITE_CONSTRAINT' ||
      value.errno === 1062 ||
      value.driverError?.code === 'ER_DUP_ENTRY' ||
      value.driverError?.code === 'SQLITE_CONSTRAINT' ||
      value.driverError?.errno === 1062
    );
  }
  private paginate<T>(
    items: T[],
    query: InventoryOperationListQueryDto,
    total: number,
  ) {
    return {
      items,
      page: query.page,
      page_size: query.page_size,
      total_items: total,
      total_pages: total === 0 ? 0 : Math.ceil(total / query.page_size),
    };
  }
  private async audit(
    manager: import('typeorm').EntityManager,
    organizationId: number,
    projectId: number,
    entity: string,
    entityId: number | null,
    operation: string,
    actorId: number,
    changes: Record<string, unknown>,
  ) {
    await manager.getRepository(InventoryOperationAuditLogEntity).save({
      organizationId,
      projectId,
      entity,
      entityId,
      operation,
      performedBy: actorId,
      changes,
    });
  }
  private numericId(value: number): number;
  private numericId(value: number | null): number | null;
  private numericId(value: number | null): number | null {
    if (value == null) return null;
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1)
      throw new Error('Inventory operation ID outside the safe integer range');
    return id;
  }
  private sessionResponse(row: InventorySessionEntity) {
    return {
      id: this.numericId(row.id),
      organization_id: this.numericId(row.organizationId),
      project_id: this.numericId(row.projectId),
      name: row.name,
      status: row.status,
      started_at: row.startedAt,
      finished_at: row.finishedAt,
      cancelled_at: row.cancelledAt,
      cancellation_reason: row.cancellationReason,
      created_by_id: this.numericId(row.createdById),
      metadata: row.metadata,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }
  private roundResponse(row: InventoryRoundEntity) {
    return {
      id: this.numericId(row.id),
      session_id: this.numericId(row.sessionId),
      round_number: row.roundNumber,
      kind: row.kind,
      type: row.kind,
      inventory_item_id: this.numericId(row.inventoryItemId),
      reason: row.reason,
      status: row.status,
      requested_by_id: this.numericId(row.requestedById),
      started_at: row.startedAt,
      finished_at: row.finishedAt,
      created_by_id: this.numericId(row.requestedById),
      created_at: row.createdAt,
    };
  }
  private observationResponse(row: InventoryObservationEntity) {
    return {
      id: this.numericId(row.id),
      session_id: this.numericId(row.sessionId),
      round_id: this.numericId(row.roundId),
      inventory_item_id: this.numericId(row.inventoryItemId),
      field_agent_id: this.numericId(row.fieldAgentId),
      prior_observation_id: this.numericId(row.priorObservationId),
      idempotency_key: row.idempotencyKey,
      result: row.result,
      observed_plate: row.observedPlate,
      observed_serial_number: row.observedSerialNumber,
      unit_text: row.unitText,
      sector_text: row.sectorText,
      location_text: row.locationText,
      notes: row.notes,
      captured_at: row.capturedAt,
      received_at: row.receivedAt,
    };
  }
  private evidenceResponse(row: InventoryObservationEvidenceEntity) {
    return {
      id: this.numericId(row.id),
      organization_id: this.numericId(row.organizationId),
      project_id: this.numericId(row.projectId),
      session_id: this.numericId(row.sessionId),
      round_id: this.numericId(row.roundId),
      observation_id: this.numericId(row.observationId),
      storage_provider: row.storageProvider,
      bucket: row.bucket,
      storage_key: row.storageKey,
      original_name: row.originalName,
      mime_type: row.mimeType,
      size_bytes: row.sizeBytes,
      checksum: row.checksum,
      status: row.status,
      created_by_id: this.numericId(row.createdById),
      confirmed_at: row.confirmedAt,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }
  private reconciliationResponse(
    row: InventoryReconciliationEntity,
  ): InventoryReconciliationResponseDto {
    return {
      id: this.numericId(row.id),
      session_id: this.numericId(row.sessionId),
      run_number: row.runNumber,
      inventory_item_id: this.numericId(row.inventoryItemId),
      observation_id: this.numericId(row.observationId),
      accounting_item_id: this.numericId(row.accountingItemId),
      status: row.status,
      physical_plate: row.physicalPlate,
      accounting_plate: row.accountingPlate,
      evidence: row.evidence,
      created_by_id: this.numericId(row.createdById),
      created_at: row.createdAt,
    };
  }
  private consolidationResponse(row: InventoryConsolidationEntity) {
    return {
      id: this.numericId(row.id),
      session_id: this.numericId(row.sessionId),
      reconciliation_id: this.numericId(row.reconciliationId),
      inventory_item_id: this.numericId(row.inventoryItemId),
      decision: row.decision,
      notes: row.notes,
      evidence_snapshot: row.evidenceSnapshot,
      decided_by_id: this.numericId(row.decidedById),
      decided_at: row.decidedAt,
    };
  }
  private valuationResponse(row: AssetValuationEntity) {
    return {
      id: this.numericId(row.id),
      inventory_item_id: this.numericId(row.inventoryItemId),
      batch_operation_id: this.numericId(row.batchOperationId),
      source: row.source,
      new_value: row.newValue,
      used_value: row.usedValue,
      valuation_date: row.valuationDate,
      notes: row.notes,
      responsible_by_id: this.numericId(row.responsibleById),
      created_at: row.createdAt,
    };
  }
}
