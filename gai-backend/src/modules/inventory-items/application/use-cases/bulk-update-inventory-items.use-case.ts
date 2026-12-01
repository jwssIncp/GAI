import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ProjectEntity } from '../../../projects/infrastructure/persistence/project.entity';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import { InventoryItemAuditOperation } from '../../domain/enums/inventory-item-audit-operation.enum';
import { InventoryItemStatus } from '../../domain/enums/inventory-item-status.enum';
import { InventoryItemAuditLogEntity } from '../../infrastructure/persistence/inventory-item-audit-log.entity';
import { InventoryItemEntity } from '../../infrastructure/persistence/inventory-item.entity';
import { applyInventoryItemFilters } from '../../infrastructure/persistence/inventory-item-filters';
import {
  BULK_UPDATE_FIELDS,
  BulkUpdateInventoryItemsDto,
  type BulkUpdateField,
} from '../dto/bulk-update-inventory-items.dto';
import { EDITABLE_INVENTORY_ITEM_STATUSES } from '../dto/inventory-item-inputs';
import {
  InventoryItemActorContext,
  InventoryItemScopeService,
} from '../services/inventory-item-scope.service';

/** Máximo de itens alterados por operação. */
export const BULK_UPDATE_LIMIT = 5000;

const PROPERTY: Record<BulkUpdateField, keyof InventoryItemEntity> = {
  unit_text: 'unitText',
  address_text: 'addressText',
  location_text: 'locationText',
  description: 'description',
  brand: 'brand',
  model: 'model',
  capacity: 'capacity',
  source: 'source',
  notes: 'notes',
  status: 'status',
};

/** Limite de tamanho por campo (o da coluna no banco). */
const MAX_LENGTH: Partial<Record<BulkUpdateField, number>> = {
  unit_text: 255,
  brand: 100,
  model: 100,
  capacity: 100,
  source: 50,
};

/**
 * Edição em massa e "renomear valor" (sistema anterior): grava um valor num
 * campo de uma lista fechada para os itens selecionados por IDs ou por filtro
 * (renomear = filtrar a coluna pelo valor antigo e gravar o novo).
 *
 * Sempre em duas etapas: a prévia devolve quantos itens mudam; a confirmação
 * repete o pedido com `expected_count` e é recusada (409) se o número mudou.
 * Itens desativados ou removidos ficam de fora. Cada item alterado recebe
 * auditoria própria e nova versão de sincronização para o app.
 */
@Injectable()
export class BulkUpdateInventoryItemsUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    private readonly scope: InventoryItemScopeService,
    private readonly db: DataSource,
  ) {}

  async execute(
    projectId: number,
    dto: BulkUpdateInventoryItemsDto,
    actor: InventoryItemActorContext,
  ): Promise<{ affected: number; updated: number; preview: boolean }> {
    const project = await this.projects.findById(projectId);
    if (!project)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    this.scope.assertCanAccessOrganization(actor, project.organizationId);
    this.scope.assertProjectAllowsMutation(project);
    const value = this.normalizeValue(dto);
    const property = PROPERTY[dto.field];

    return this.db.transaction(async (manager) => {
      // Trava o projeto (MySQL): a prévia confirmada não concorre com outra edição em massa.
      await manager.getRepository(ProjectEntity).findOne({
        where: { id: projectId },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      const items = await this.select(
        manager,
        projectId,
        project.organizationId,
        dto,
      );
      const changing = items.filter(
        (item) => (item[property] ?? null) !== value,
      );
      if (changing.length > BULK_UPDATE_LIMIT)
        throw new ConflictException({
          code: 'BULK_UPDATE_TOO_LARGE',
          message: `A operação alteraria ${changing.length} itens; o máximo é ${BULK_UPDATE_LIMIT}. Refine o filtro.`,
        });
      if (dto.preview)
        return { affected: changing.length, updated: 0, preview: true };
      if (dto.expected_count !== changing.length)
        throw new ConflictException({
          code: 'BULK_UPDATE_COUNT_CHANGED',
          message: `A prévia indicava ${dto.expected_count ?? 0} itens, mas agora são ${changing.length}. Gere a prévia de novo.`,
        });
      for (const item of changing) {
        const before = item[property] ?? null;
        (item as unknown as Record<string, unknown>)[property] = value;
        item.updatedById = actor.id;
        await manager.getRepository(InventoryItemEntity).save(item);
        await manager.getRepository(InventoryItemAuditLogEntity).save({
          inventoryItemId: item.id,
          organizationId: item.organizationId,
          projectId: item.projectId,
          operation: InventoryItemAuditOperation.UPDATE,
          performedBy: actor.id,
          changes: {
            [dto.field]: { before, after: value },
            bulk_update: { before: null, after: true },
          },
        });
      }
      return {
        affected: changing.length,
        updated: changing.length,
        preview: false,
      };
    });
  }

  private async select(
    manager: EntityManager,
    projectId: number,
    organizationId: number,
    dto: BulkUpdateInventoryItemsDto,
  ): Promise<InventoryItemEntity[]> {
    const qb = manager
      .getRepository(InventoryItemEntity)
      .createQueryBuilder('item')
      .where('item.projectId = :projectId', { projectId })
      .andWhere('item.organizationId = :organizationId', { organizationId })
      .andWhere('item.deletedAt IS NULL')
      .andWhere('item.status NOT IN (:...gone)', {
        gone: [InventoryItemStatus.INACTIVE, InventoryItemStatus.REMOVED],
      });
    const selection = dto.selection;
    if (selection.kind === 'ids') {
      if (!selection.ids?.length || selection.filters)
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message:
            'Seleção por IDs exige uma lista de itens e não aceita filtros.',
        });
      qb.andWhere('item.id IN (:...ids)', { ids: selection.ids });
    } else {
      if (selection.ids?.length)
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Seleção por filtro não aceita IDs.',
        });
      const f = selection.filters ?? {};
      applyInventoryItemFilters(qb, {
        status: f.status,
        oldPlate: this.scope.normalizePlate(f.old_plate) ?? undefined,
        newPlate: this.scope.normalizePlate(f.new_plate) ?? undefined,
        description: f.description,
        search: f.search,
        columns: {
          unit_text: f.unit_text,
          address_text: f.address_text,
          location_text: f.location_text,
          brand: f.brand,
          model: f.model,
          source: f.source,
        },
        createdById: f.created_by_id,
      });
      if (selection.exclude_ids?.length)
        qb.andWhere('item.id NOT IN (:...excluded)', {
          excluded: selection.exclude_ids,
        });
    }
    return qb.orderBy('item.id', 'ASC').getMany();
  }

  private normalizeValue(dto: BulkUpdateInventoryItemsDto): string | null {
    if (!BULK_UPDATE_FIELDS.includes(dto.field))
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Campo não pode ser alterado em massa.',
      });
    const text =
      dto.value === null || dto.value === undefined
        ? null
        : dto.value.trim().replace(/\s+/g, ' ') || null;
    if (dto.field === 'status') {
      if (
        !text ||
        !(EDITABLE_INVENTORY_ITEM_STATUSES as readonly string[]).includes(text)
      )
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message:
            'Situação inválida. Para desativar itens, use a ação Desativar.',
        });
      return text;
    }
    const max = MAX_LENGTH[dto.field];
    if (text && max && text.length > max)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `O valor pode ter no máximo ${max} caracteres neste campo.`,
      });
    if (dto.field === 'description' && !text)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'A descrição não pode ficar vazia.',
      });
    return text;
  }
}
