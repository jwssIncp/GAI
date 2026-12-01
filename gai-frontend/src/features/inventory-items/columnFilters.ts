/** Valor que a API entende como "célula vazia". */
export const EMPTY_FILTER_VALUE = '__empty__';

/** Filtros por coluna da lista de itens: nome do parâmetro → coluna e rótulo. */
export const columnFilters = [
  { param: 'unit_text', column: 'unit_text', label: 'Unidade' },
  { param: 'address_text', column: 'address_text', label: 'Endereço' },
  { param: 'location_text', column: 'location_text', label: 'Localização' },
  { param: 'brand', column: 'brand', label: 'Marca' },
  { param: 'model', column: 'model', label: 'Modelo' },
  { param: 'source', column: 'source', label: 'Fonte de consulta' },
  { param: 'created_by_id', column: 'technician', label: 'Técnico' },
] as const;
export type ColumnFilterParam = (typeof columnFilters)[number]['param'];
export type ColumnFilterValues = Partial<Record<ColumnFilterParam, string>>;
