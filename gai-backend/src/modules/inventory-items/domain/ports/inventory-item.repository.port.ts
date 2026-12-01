import { InventoryItem } from '../entities/inventory-item';
import { InventoryItemAuditOperation } from '../enums/inventory-item-audit-operation.enum';
import type { InventoryItemFilters } from '../../infrastructure/persistence/inventory-item-filters';

export interface ListInventoryItemsParams extends InventoryItemFilters {
  page: number;
  pageSize: number;
  organizationId?: number;
  projectId?: number;
}

export interface InventoryItemAuditEntry {
  inventoryItemId: number;
  organizationId: number;
  projectId: number;
  operation: InventoryItemAuditOperation;
  performedBy: number | null;
  changes: Record<string, { before: unknown; after: unknown }>;
}

export const INVENTORY_ITEM_REPOSITORY = Symbol('INVENTORY_ITEM_REPOSITORY');

export interface InventoryItemRepository {
  findById(id: number): Promise<InventoryItem | null>;
  list(
    params: ListInventoryItemsParams,
  ): Promise<{ items: InventoryItem[]; total: number }>;
  saveWithAudit(
    item: InventoryItem,
    audit: InventoryItemAuditEntry,
  ): Promise<InventoryItem>;
}
