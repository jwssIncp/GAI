import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  loadUserNames,
  userNameOf,
} from '../../../auth/application/services/user-names';
import { InventoryItemAuditLogEntity } from '../../infrastructure/persistence/inventory-item-audit-log.entity';
import { InventoryItemActorContext } from '../services/inventory-item-scope.service';
import { GetInventoryItemUseCase } from './get-inventory-item.use-case';

/**
 * Histórico de alterações de um item (auditoria): quem mudou, o quê (antes e
 * depois) e quando. Mais recente primeiro. O acesso ao item é conferido pelo
 * mesmo caminho do detalhe (organização e projeto).
 */
@Injectable()
export class GetInventoryItemHistoryUseCase {
  constructor(
    private readonly getItem: GetInventoryItemUseCase,
    private readonly db: DataSource,
  ) {}

  async execute(
    projectId: number,
    itemId: number,
    actor: InventoryItemActorContext,
    page = 1,
    pageSize = 20,
  ) {
    const item = await this.getItem.execute(itemId, actor, projectId);
    const [rows, total] = await this.db
      .getRepository(InventoryItemAuditLogEntity)
      .findAndCount({
        where: {
          inventoryItemId: item.id,
          projectId: item.project_id,
          organizationId: item.organization_id,
        },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
    const names = await loadUserNames(
      this.db.manager,
      rows.map((row) => row.performedBy),
    );
    return {
      items: rows.map((row) => ({
        id: Number(row.id),
        operation: row.operation,
        changes: row.changes,
        performed_by_id:
          row.performedBy === null ? null : Number(row.performedBy),
        performed_by_name: userNameOf(names, row.performedBy),
        created_at: row.createdAt.toISOString(),
      })),
      page,
      page_size: pageSize,
      total_items: total,
      total_pages: total === 0 ? 0 : Math.ceil(total / pageSize),
    };
  }
}
