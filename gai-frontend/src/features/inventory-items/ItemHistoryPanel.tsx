import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { inventoryItemsApi } from '@/api/endpoints';
import { Pagination } from '@/components/base/Pagination';
import { ErrorState, LoadingState } from '@/components/base/States';
import { formatDateTime } from '@/utils/format';
import { userLabel } from '@/utils/userName';
import type { InventoryItemHistoryEntry } from '@/types/api';
import { inventoryItemStatusLabels } from './inventoryItemSchemas';

const operationLabels: Record<string, string> = {
  create: 'Cadastro',
  update: 'Edição',
  deactivate: 'Desativação',
  reactivate: 'Reativação',
  VALUATION: 'Avaliação',
  IMPORT_PHYSICAL_EVIDENCE: 'Importação de evidências físicas',
};

const fieldLabels: Record<string, string> = {
  external_item_id: 'ID externo',
  sequence: 'Sequência',
  old_plate: 'Placa antiga',
  old_plate_2: 'Placa antiga 2',
  new_plate: 'Placa nova',
  unit_text: 'Unidade',
  address_text: 'Endereço',
  location_text: 'Localização',
  description: 'Descrição',
  brand: 'Marca',
  model: 'Modelo',
  serial_number: 'Número de série',
  capacity: 'Capacidade',
  year: 'Ano',
  notes: 'Observações',
  source: 'Fonte de consulta',
  used_value: 'Valor usado',
  new_value: 'Valor novo',
  status: 'Status',
  metadata: 'Metadados',
  deleted_at: 'Desativado em',
  asset_valuation_id: 'Avaliação',
};

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '(vazio)';
  if (field === 'status' && typeof value === 'string') return inventoryItemStatusLabels[value as keyof typeof inventoryItemStatusLabels] ?? value;
  if (field === 'asset_valuation_id') return `#${String(value)}`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Histórico de alterações do item: quem mudou, o quê (antes → depois) e quando. */
export function ItemHistoryPanel({ projectId, itemId }: { projectId: number; itemId: number }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['inventory-items', 'project', projectId, 'history', itemId, page],
    queryFn: () => inventoryItemsApi.history(projectId, itemId, { page, page_size: 10 }),
  });
  const data = query.data;
  return (
    <section className="grid gap-3" aria-label="Histórico de alterações">
      <div>
        <h3 className="font-semibold">Histórico de alterações</h3>
        <p className="text-xs text-muted-foreground">Quem alterou o item, o que mudou e quando. Mais recente primeiro.</p>
      </div>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState message={(query.error as Error).message} /> : data ? (
        data.items.length ? (
          <>
            <ol className="grid gap-2">
              {data.items.map((entry) => (
                <li key={entry.id} className="rounded-lg border p-3">
                  <p className="font-medium">
                    {operationLabels[entry.operation] ?? entry.operation} · {formatDateTime(entry.created_at)} · {entry.performed_by_id ? userLabel(entry.performed_by_name) : 'Sistema'}
                  </p>
                  <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground">
                    {Object.entries(entry.changes ?? {}).map(([field, change]) => (
                      <li key={field}>
                        <span className="text-foreground">{fieldLabels[field] ?? field}:</span> {show(field, change?.before)} → {show(field, change?.after)}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            <Pagination page={data.page} totalPages={data.total_pages} onPageChange={setPage} />
          </>
        ) : <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p>
      ) : null}
    </section>
  );
}
