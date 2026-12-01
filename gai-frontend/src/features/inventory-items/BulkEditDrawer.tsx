import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { inventoryItemsApi } from '@/api/endpoints';
import { FormField } from '@/components/base/FormField';
import { ErrorState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { DrawerForm } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { BulkUpdateField, BulkUpdateRequest } from '@/types/api';
import { ColumnValueFilter } from './ColumnValueFilter';
import { editableInventoryItemStatuses, inventoryItemStatusLabels } from './inventoryItemSchemas';

const fieldLabels: Record<BulkUpdateField, string> = {
  unit_text: 'Unidade',
  address_text: 'Endereço',
  location_text: 'Localização',
  description: 'Descrição',
  brand: 'Marca',
  model: 'Modelo',
  capacity: 'Capacidade',
  source: 'Fonte de consulta',
  notes: 'Observações',
  status: 'Status',
};
/** Colunas que podem ser renomeadas (têm filtro por valor). */
const renameColumns = ['unit_text', 'address_text', 'location_text', 'brand', 'model', 'source'] as const;

type Mode = 'bulk' | 'rename';

/**
 * Edição em massa (itens do filtro atual) e "Renomear valor" de uma coluna.
 * Sempre mostra a prévia (quantos itens mudam) antes de gravar.
 */
export function BulkEditDrawer({ projectId, open, onOpenChange, filters, filtered }: { projectId: number; open: boolean; onOpenChange: (open: boolean) => void; filters: Record<string, string | number | undefined>; filtered: boolean }) {
  const client = useQueryClient();
  const [mode, setMode] = useState<Mode>('bulk');
  const [field, setField] = useState<BulkUpdateField>('unit_text');
  const [value, setValue] = useState('');
  const [from, setFrom] = useState('');
  const [preview, setPreview] = useState<number | null>(null);
  const request = (): Omit<BulkUpdateRequest, 'preview' | 'expected_count'> =>
    mode === 'rename'
      ? { selection: { kind: 'filters', filters: { [field]: from } }, field, value: value.trim() || null }
      : { selection: { kind: 'filters', filters }, field, value: value.trim() || null };
  const reset = () => { setPreview(null); run.reset(); };
  const run = useMutation({
    mutationFn: (confirm: boolean) => inventoryItemsApi.bulkUpdate(projectId, { ...request(), preview: !confirm, ...(confirm ? { expected_count: preview ?? 0 } : {}) }),
    onSuccess: async (result) => {
      if (result.preview) { setPreview(result.affected); return; }
      await client.invalidateQueries({ queryKey: ['inventory-items', 'project', projectId] });
      setPreview(null);
      setValue('');
      setFrom('');
      onOpenChange(false);
    },
  });
  const canPreview = mode === 'rename' ? Boolean(from) : true;
  return (
    <DrawerForm open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }} title="Editar em massa">
      <div className="grid gap-4 text-sm">
        <div role="radiogroup" aria-label="Tipo de alteração" className="flex gap-4">
          <label className="flex items-center gap-2"><input type="radio" name="bulk-mode" checked={mode === 'bulk'} onChange={() => { setMode('bulk'); reset(); }} /> Itens do filtro atual</label>
          <label className="flex items-center gap-2"><input type="radio" name="bulk-mode" checked={mode === 'rename'} onChange={() => { setMode('rename'); if (!(renameColumns as readonly string[]).includes(field)) setField('unit_text'); reset(); }} /> Renomear valor</label>
        </div>
        {mode === 'bulk' && !filtered ? <p className="rounded-md border border-amber-500/60 p-2 text-amber-800 dark:text-amber-200">Nenhum filtro aplicado: a alteração vale para todos os itens ativos do projeto.</p> : null}
        <FormField label="Campo">
          <select aria-label="Campo" className="h-10 rounded-md border bg-background px-3" value={field} onChange={(e) => { setField(e.target.value as BulkUpdateField); setValue(''); setFrom(''); reset(); }}>
            {(mode === 'rename' ? renameColumns : (Object.keys(fieldLabels) as BulkUpdateField[])).map((key) => <option key={key} value={key}>{fieldLabels[key]}</option>)}
          </select>
        </FormField>
        {mode === 'rename' ? (
          <FormField label="Valor atual">
            <ColumnValueFilter projectId={projectId} column={field} label={fieldLabels[field]} value={from} onChange={(next) => { setFrom(next); reset(); }} />
          </FormField>
        ) : null}
        <FormField label={mode === 'rename' ? 'Novo valor' : 'Novo valor'} hint={field === 'status' ? undefined : 'Vazio apaga o valor (exceto Descrição).'}>
          {field === 'status' ? (
            <select aria-label="Novo valor" className="h-10 rounded-md border bg-background px-3" value={value} onChange={(e) => { setValue(e.target.value); reset(); }}>
              <option value="">Escolha</option>
              {editableInventoryItemStatuses.map((s) => <option key={s} value={s}>{inventoryItemStatusLabels[s]}</option>)}
            </select>
          ) : <Input aria-label="Novo valor" maxLength={255} value={value} onChange={(e) => { setValue(e.target.value); reset(); }} />}
        </FormField>
        {preview !== null ? (
          <p role="status" className="font-medium">{preview === 0 ? 'Nenhum item muda com esta alteração.' : `${preview} ${preview === 1 ? 'item será alterado' : 'itens serão alterados'}. Itens desativados ficam de fora.`}</p>
        ) : null}
        {run.isError ? <ErrorState message={(run.error as Error).message} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={!canPreview} loading={run.isPending && preview === null} onClick={() => run.mutate(false)}>Ver prévia</Button>
          <Button type="button" disabled={!preview} loading={run.isPending && preview !== null} onClick={() => run.mutate(true)}>Confirmar alteração</Button>
        </div>
      </div>
    </DrawerForm>
  );
}
