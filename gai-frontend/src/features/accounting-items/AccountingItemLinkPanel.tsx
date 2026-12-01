import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { accountingItemsApi } from '@/api/endpoints';
import { EntityCombobox } from '@/components/base/EntityCombobox';
import { ErrorState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { inventoryItemSource } from '@/features/inventory-operations/inventorySources';
import type { InventoryAccountingItem } from '@/types/api';
import { accountingItemKeys } from './accountingItemsQueries';

/**
 * Vínculo manual 1 para 1 com um item inventariado. Grava no bem contábil a
 * placa nova, a descrição e a localização do item físico (usadas na conciliação).
 */
export function AccountingItemLinkPanel({ projectId, item }: { projectId: number; item: InventoryAccountingItem }) {
  const client = useQueryClient();
  const context = useMemo(() => ({ project_id: projectId }), [projectId]);
  const [inventoryItemId, setInventoryItemId] = useState<number | null>(null);
  const done = async () => {
    setInventoryItemId(null);
    await client.invalidateQueries({ queryKey: accountingItemKeys.project(projectId) });
  };
  const link = useMutation({ mutationFn: (id: number) => accountingItemsApi.link(projectId, item.id, id), onSuccess: done });
  const unlink = useMutation({ mutationFn: () => accountingItemsApi.unlink(projectId, item.id), onSuccess: done });
  const error = link.error ?? unlink.error;
  return (
    <section className="grid gap-3 rounded-lg border p-4" aria-label="Vínculo com item inventariado">
      <div>
        <h3 className="font-semibold">Vínculo com item inventariado</h3>
        <p className="text-xs text-muted-foreground">Cada item inventariado só pode estar vinculado a um bem contábil. A próxima conciliação usa a placa vinculada.</p>
      </div>
      {item.new_inventory_plate ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>Vinculado à placa <strong>{item.new_inventory_plate}</strong>{item.inventory_description ? ` · ${item.inventory_description}` : ''}</p>
          <Button type="button" variant="outline" loading={unlink.isPending} onClick={() => unlink.mutate()}>Desfazer vínculo</Button>
        </div>
      ) : <p className="text-muted-foreground">Sem vínculo.</p>}
      <div className="flex flex-wrap items-end gap-2">
        <EntityCombobox className="min-w-64 flex-1" aria-label="Item inventariado para vincular" placeholder="Busque o item (descrição, placa)" source={inventoryItemSource} context={context} value={inventoryItemId} onChange={setInventoryItemId} />
        <Button type="button" disabled={!inventoryItemId} loading={link.isPending} onClick={() => inventoryItemId && link.mutate(inventoryItemId)}>{item.new_inventory_plate ? 'Trocar vínculo' : 'Vincular'}</Button>
      </div>
      {error ? <ErrorState message={(error as Error).message} /> : null}
    </section>
  );
}
