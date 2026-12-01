import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { inventoryItemsApi } from '@/api/endpoints';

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

/**
 * Seleção por valor de uma coluna, com a quantidade de itens de cada valor
 * (filtro por coluna do sistema anterior). Os valores só são buscados quando a
 * pessoa abre a lista.
 */
export function ColumnValueFilter({ projectId, column, label, value, onChange }: { projectId: number; column: string; label: string; value: string; onChange: (value: string) => void }) {
  const [active, setActive] = useState(Boolean(value));
  const query = useQuery({
    queryKey: ['inventory-items', 'project', projectId, 'column-values', column],
    queryFn: () => inventoryItemsApi.columnValues(projectId, column),
    enabled: active,
    staleTime: 60_000,
  });
  const values = query.data?.values ?? [];
  return (
    <select
      aria-label={`Filtrar por ${label.toLowerCase()}`}
      className="h-10 max-w-56 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
      value={value}
      onFocus={() => setActive(true)}
      onMouseDown={() => setActive(true)}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{label}: todos</option>
      {query.isLoading ? <option disabled>Carregando…</option> : null}
      {/* Valor escolhido antes de a lista carregar continua visível. */}
      {value && !values.some((v) => (v.value ?? EMPTY_FILTER_VALUE) === value) ? <option value={value}>{value === EMPTY_FILTER_VALUE ? '(vazio)' : value}</option> : null}
      {values.map((v) => (
        <option key={v.value ?? EMPTY_FILTER_VALUE} value={v.value ?? EMPTY_FILTER_VALUE}>
          {v.label} ({v.count})
        </option>
      ))}
      {query.data?.truncated ? <option disabled>Há mais valores: use a busca</option> : null}
    </select>
  );
}
