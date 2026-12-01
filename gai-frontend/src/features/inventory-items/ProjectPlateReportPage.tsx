import { useQuery } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { useParams } from 'react-router-dom';
import { inventoryItemsApi } from '@/api/endpoints';
import { Kpi, KpiGrid } from '@/components/base/Cards';
import { DataTable, type Column } from '@/components/base/DataTable';
import { PageContainer } from '@/components/base/PageContainer';
import { PageHeader } from '@/components/base/PageHeader';
import { SectionTitle } from '@/components/base/SectionTitle';
import { ErrorState, LoadingState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/utils/format';
import type { PlateReportItem } from '@/types/api';

type DuplicateRow = { plate: string; item: PlateReportItem; first: boolean };

const technicianName = (item: PlateReportItem) => item.technician?.name ?? (item.technician ? 'Usuário sem nome' : 'Escritório / importação');

/**
 * Pendências de placa (antiga aba "Pendências" do sistema anterior): furos na
 * numeração das placas novas, placas novas e antigas repetidas e a última placa
 * registrada por técnico. Só leitura; o tratamento é feito no item.
 */
export function ProjectPlateReportPage() {
  const projectId = Number(useParams().projectId);
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [range, setRange] = useState<{ from?: number; to?: number }>({});
  const query = useQuery({
    queryKey: ['inventory-items', 'project', projectId, 'plate-report', range],
    queryFn: () => inventoryItemsApi.plateReport(projectId, range),
  });

  function apply(event: FormEvent) {
    event.preventDefault();
    setRange({ from: draft.from ? Number(draft.from) : undefined, to: draft.to ? Number(draft.to) : undefined });
  }

  const itemColumns = (withPlate: boolean): Column<DuplicateRow>[] => [
    ...(withPlate ? [{ header: 'Placa', cell: (row: DuplicateRow) => (row.first ? <strong>{row.plate}</strong> : '') }] : []),
    { header: 'Descrição', cell: (row) => row.item.description ?? '-' },
    { header: 'Placa nova', cell: (row) => row.item.new_plate ?? '-' },
    { header: 'Placas antigas', cell: (row) => [row.item.old_plate, row.item.old_plate_2].filter(Boolean).join(' / ') || '-' },
    { header: 'Unidade', cell: (row) => row.item.unit_text ?? '-' },
    { header: 'Localização', cell: (row) => row.item.location_text ?? '-' },
    { header: 'Técnico', cell: (row) => technicianName(row.item) },
    { header: 'Registrado em', cell: (row) => (row.item.created_at ? formatDateTime(row.item.created_at) : '-') },
  ];
  const flatten = (groups: { plate: string; items: PlateReportItem[] }[]): DuplicateRow[] =>
    groups.flatMap((group) => group.items.map((item, index) => ({ plate: group.plate, item, first: index === 0 })));
  const lastColumns: Column<PlateReportItem>[] = [
    { header: 'Técnico', cell: technicianName },
    { header: 'Última placa nova', cell: (item) => <strong>{item.new_plate}</strong> },
    { header: 'Descrição', cell: (item) => item.description ?? '-' },
    { header: 'Localização', cell: (item) => item.location_text ?? '-' },
    { header: 'Registrado em', cell: (item) => (item.created_at ? formatDateTime(item.created_at) : '-') },
  ];

  const data = query.data;
  return (
    <PageContainer>
      <PageHeader title="Pendências de placa" description="Furos na numeração, placas repetidas e a última placa de cada técnico. Só itens ativos contam." />
      <form className="flex flex-wrap items-end gap-2" onSubmit={apply} aria-label="Faixa de placas novas">
        <label className="grid gap-1 text-sm">
          <span>Placa inicial</span>
          <input type="number" min={0} className="h-10 w-40 rounded-md border bg-background px-3" value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} placeholder="Menor placa" />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Placa final</span>
          <input type="number" min={0} className="h-10 w-40 rounded-md border bg-background px-3" value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} placeholder="Maior placa" />
        </label>
        <Button type="submit" variant="outline">Aplicar faixa</Button>
      </form>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} /> : data ? (
        <div className="grid gap-6">
          <KpiGrid label="Resumo das placas">
            <Kpi label="Itens ativos" value={data.totals.items} />
            <Kpi label="Com placa nova" value={data.totals.with_new_plate} hint={`${data.totals.non_numeric_new_plates} com letras`} />
            <Kpi label="Furos na numeração" value={data.missing_new_plates.count} tone={data.missing_new_plates.count ? 'warning' : 'default'} hint={data.missing_new_plates.from !== null ? `Faixa ${data.missing_new_plates.from} a ${data.missing_new_plates.to}` : 'Sem placas numéricas'} />
            <Kpi label="Placas novas repetidas" value={data.duplicated_new_plates.length} tone={data.duplicated_new_plates.length ? 'warning' : 'default'} />
            <Kpi label="Placas antigas repetidas" value={data.duplicated_old_plates.length} tone={data.duplicated_old_plates.length ? 'warning' : 'default'} />
          </KpiGrid>
          <section className="grid gap-2">
            <SectionTitle title="Furos na numeração" help="Números de placa nova sem nenhum item ativo dentro da faixa. Justifique em Pendências patrimoniais (Gerar pendências)." />
            {data.missing_new_plates.ranges.length ? (
              <ul className="flex flex-wrap gap-2" aria-label="Faixas sem placa">
                {data.missing_new_plates.ranges.map((range) => <li key={range} className="rounded-md border px-2 py-1 text-sm tabular-nums">{range.replace('-', ' a ')}</li>)}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Nenhum furo na faixa.</p>}
          </section>
          <section className="grid gap-2">
            <SectionTitle title="Placas novas repetidas" />
            <DataTable caption="Placas novas repetidas" columns={itemColumns(true)} items={flatten(data.duplicated_new_plates)} getKey={(row) => `${row.plate}-${row.item.id}`} />
          </section>
          <section className="grid gap-2">
            <SectionTitle title="Placas antigas repetidas" help="Considera a placa antiga e a placa antiga 2 juntas." />
            <DataTable caption="Placas antigas repetidas" columns={itemColumns(true)} items={flatten(data.duplicated_old_plates)} getKey={(row) => `${row.plate}-${row.item.id}`} />
          </section>
          <section className="grid gap-2">
            <SectionTitle title="Última placa por técnico" />
            <DataTable caption="Última placa por técnico" columns={lastColumns} items={data.last_new_plate_by_technician} getKey={(item) => item.id} />
          </section>
        </div>
      ) : null}
    </PageContainer>
  );
}
