import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { InventoryItemStatus } from '../../domain/enums/inventory-item-status.enum';

/** Valor de filtro de coluna que significa "célula vazia". */
export const EMPTY_FILTER_VALUE = '__empty__';

/** Colunas com filtro por valor (lista de valores distintos na tela). */
export const INVENTORY_ITEM_COLUMN_FILTERS = {
  unit_text: 'unitText',
  address_text: 'addressText',
  location_text: 'locationText',
  brand: 'brand',
  model: 'model',
  source: 'source',
} as const;
export type InventoryItemColumnFilter =
  keyof typeof INVENTORY_ITEM_COLUMN_FILTERS;

/**
 * Filtros da lista de itens do projeto. São os mesmos na tela e na exportação
 * (a planilha sai exatamente com o que a lista mostra).
 */
export interface InventoryItemFilters {
  status?: InventoryItemStatus;
  oldPlate?: string;
  newPlate?: string;
  description?: string;
  search?: string;
  columns?: Partial<Record<InventoryItemColumnFilter, string>>;
  /** Técnico = usuário que registrou o item; 0 = sem técnico (escritório/importação). */
  createdById?: number;
}

/** Aplica os filtros a uma consulta cujo alias de item é `alias`. */
export function applyInventoryItemFilters<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  filters: InventoryItemFilters,
  alias = 'item',
): SelectQueryBuilder<T> {
  if (filters.status)
    qb.andWhere(`${alias}.status = :f_status`, { f_status: filters.status });
  if (filters.oldPlate)
    // Placa antiga procura nas duas (modelo 1 e 2).
    qb.andWhere(
      `(${alias}.oldPlate = :f_oldPlate OR ${alias}.oldPlate2 = :f_oldPlate)`,
      { f_oldPlate: filters.oldPlate },
    );
  if (filters.newPlate)
    qb.andWhere(`${alias}.newPlate = :f_newPlate`, {
      f_newPlate: filters.newPlate,
    });
  if (filters.description)
    qb.andWhere(`LOWER(${alias}.description) LIKE :f_description`, {
      f_description: `%${filters.description.toLowerCase()}%`,
    });
  if (filters.search) {
    const fields = [
      'description',
      'oldPlate',
      'oldPlate2',
      'newPlate',
      'unitText',
      'addressText',
      'locationText',
      'brand',
      'model',
      'serialNumber',
    ];
    qb.andWhere(
      `(${fields.map((f) => `LOWER(${alias}.${f}) LIKE :f_term`).join(' OR ')})`,
      { f_term: `%${filters.search.toLowerCase()}%` },
    );
  }
  for (const [column, value] of Object.entries(filters.columns ?? {})) {
    if (value === undefined || value === '') continue;
    const property =
      INVENTORY_ITEM_COLUMN_FILTERS[column as InventoryItemColumnFilter];
    if (!property) continue;
    const param = `f_col_${column}`;
    if (value === EMPTY_FILTER_VALUE)
      qb.andWhere(
        `(${alias}.${property} IS NULL OR ${alias}.${property} = '')`,
      );
    else qb.andWhere(`${alias}.${property} = :${param}`, { [param]: value });
  }
  if (filters.createdById !== undefined) {
    if (filters.createdById === 0) qb.andWhere(`${alias}.createdById IS NULL`);
    else
      qb.andWhere(`${alias}.createdById = :f_createdById`, {
        f_createdById: filters.createdById,
      });
  }
  return qb;
}
