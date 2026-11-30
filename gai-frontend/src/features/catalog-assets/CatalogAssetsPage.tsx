import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCcw, XCircle } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { catalogAssetsApi } from '@/api/endpoints';
import { DataTable, type Column } from '@/components/base/DataTable';
import { FilterPanel } from '@/components/base/FilterPanel';
import { FormField } from '@/components/base/FormField';
import { PageContainer } from '@/components/base/PageContainer';
import { PageHeader } from '@/components/base/PageHeader';
import { Pagination } from '@/components/base/Pagination';
import { SearchInput } from '@/components/base/SearchInput';
import { ErrorState, LoadingState } from '@/components/base/States';
import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, DrawerForm } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { PermissionGate } from '@/features/auth/PermissionGate';
import { formatDateTime } from '@/utils/format';
import type { CatalogAsset } from '@/types/api';

const KEY = ['catalog-assets'] as const;

/**
 * Catálogo de bens da organização: descrições padronizadas que os itens do
 * inventário devem seguir. A lista de itens avisa quando a descrição não está aqui.
 */
export function CatalogAssetsPage() {
  const { user } = useAuth();
  const organizationId = user?.organization_id ?? null;
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | 'active' | 'inactive'>('active');
  const [editing, setEditing] = useState<CatalogAsset | 'new' | null>(null);
  const [toggling, setToggling] = useState<CatalogAsset | null>(null);
  const params = { page, page_size: 20, search: search.trim() || undefined, status: status || undefined };
  const query = useQuery({ queryKey: [...KEY, params], queryFn: () => catalogAssetsApi.list(params) });
  const refresh = () => client.invalidateQueries({ queryKey: KEY });
  const toggle = useMutation({
    mutationFn: (asset: CatalogAsset) => (asset.status === 'active' ? catalogAssetsApi.deactivate(asset.id) : catalogAssetsApi.reactivate(asset.id)),
    onSuccess: async () => { setToggling(null); await refresh(); },
  });
  const columns: Column<CatalogAsset>[] = [
    { header: 'Descrição', cell: (asset) => asset.description },
    { header: 'Categoria', cell: (asset) => asset.category ?? '-' },
    { header: 'Status', cell: (asset) => <StatusBadge value={asset.status} /> },
    { header: 'Atualizado em', cell: (asset) => formatDateTime(asset.updated_at) },
    {
      header: 'Ações',
      cell: (asset) => (
        <div className="flex items-center gap-1">
          <PermissionGate permissions={['catalog-assets:update']}>
            <Button type="button" variant="ghost" aria-label={`Editar ${asset.description}`} onClick={() => setEditing(asset)}><Pencil size={16} /></Button>
          </PermissionGate>
          <PermissionGate permissions={[asset.status === 'active' ? 'catalog-assets:deactivate' : 'catalog-assets:reactivate']}>
            <Button type="button" variant="ghost" aria-label={`${asset.status === 'active' ? 'Desativar' : 'Reativar'} ${asset.description}`} onClick={() => { toggle.reset(); setToggling(asset); }}>
              {asset.status === 'active' ? <XCircle size={16} /> : <RotateCcw size={16} />}
            </Button>
          </PermissionGate>
        </div>
      ),
    },
  ];
  const data = query.data;
  return (
    <PageContainer>
      <PageHeader
        title="Catálogo de bens"
        description="Descrições padronizadas da organização. Itens do inventário com descrição fora do catálogo aparecem com aviso na lista."
        action={organizationId ? <PermissionGate permissions={['catalog-assets:create']}><Button type="button" onClick={() => setEditing('new')}>Novo bem</Button></PermissionGate> : null}
      />
      <FilterPanel>
        <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Buscar descrição ou categoria" />
        <select aria-label="Filtrar por status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }}>
          <option value="active">Ativos</option>
          <option value="inactive">Inativos</option>
          <option value="">Todos</option>
        </select>
      </FilterPanel>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} /> : data ? (
        <>
          <DataTable caption="Catálogo de bens" columns={columns} items={data.items} getKey={(asset) => asset.id} />
          <Pagination page={data.page} totalPages={data.total_pages} onPageChange={setPage} />
        </>
      ) : null}
      <DrawerForm open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={editing === 'new' ? 'Novo bem do catálogo' : 'Editar bem do catálogo'}>
        {editing !== null ? (
          <CatalogAssetForm key={editing === 'new' ? 'new' : editing.id} organizationId={organizationId} initial={editing === 'new' ? undefined : editing} onSaved={async () => { setEditing(null); await refresh(); }} />
        ) : null}
      </DrawerForm>
      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(open) => !open && setToggling(null)}
        title={toggling?.status === 'active' ? 'Desativar bem do catálogo' : 'Reativar bem do catálogo'}
        description={toggling?.status === 'active' ? `"${toggling?.description}" deixa de valer como descrição padrão. Os itens já cadastrados não mudam.` : `"${toggling?.description ?? ''}" volta a valer como descrição padrão.`}
        variant={toggling?.status === 'active' ? 'danger' : 'primary'}
        confirmLabel={toggling?.status === 'active' ? 'Desativar' : 'Reativar'}
        busy={toggle.isPending}
        error={toggle.error ? (toggle.error as Error).message : null}
        onConfirm={() => toggling && toggle.mutate(toggling)}
      />
    </PageContainer>
  );
}

function CatalogAssetForm({ organizationId, initial, onSaved }: { organizationId: number | null; initial?: CatalogAsset; onSaved: () => Promise<void> }) {
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const save = useMutation({
    mutationFn: () =>
      initial
        ? catalogAssetsApi.update(initial.id, { description: description.trim(), category: category.trim() || null })
        : catalogAssetsApi.create({ organization_id: organizationId!, description: description.trim(), category: category.trim() || null }),
    onSuccess: onSaved,
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <FormField label="Descrição"><Input required maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} /></FormField>
      <FormField label="Categoria" optional><Input maxLength={100} value={category} onChange={(e) => setCategory(e.target.value)} /></FormField>
      {save.isError ? <ErrorState message={(save.error as Error).message} /> : null}
      <Button loading={save.isPending} disabled={!description.trim() || (!initial && !organizationId)}>{initial ? 'Salvar alterações' : 'Cadastrar bem'}</Button>
    </form>
  );
}
