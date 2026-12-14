import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '@/components/base/Pagination';
import { ErrorState, LoadingState } from '@/components/base/States';
import { DrawerForm } from '@/components/ui/dialog';
import { formatDateTime } from '@/utils/format';
import { scheduleApi, scheduleKeys, statusLabels, type ScheduleAudit, type ScheduleStatus } from './scheduleApi';
import { SCHEDULE_COLUMNS, formatScheduleDate } from './scheduleFormat';

const operationLabels: Record<string, string> = {
  SUGGESTION_APPLIED: 'Endereços do kick-off acrescentados',
  ROW_CREATED: 'Linha adicionada',
  ROW_UPDATED: 'Linha alterada',
  ROW_DELETED: 'Linha removida',
  ROWS_STATUS_CHANGED: 'Situação alterada',
  ROWS_CLEARED: 'Conteúdo limpo',
  ROWS_REORDERED: 'Ordem das linhas alterada',
  SUGGESTION_RESTORED: 'Sugestão do kick-off restaurada',
};
const fieldLabel = (field: string) =>
  field === 'status' ? 'Situação' : SCHEDULE_COLUMNS.find((column) => column.key === field)?.label ?? field;

function fieldValue(field: string, value: unknown) {
  if (value === null || value === undefined || value === '') return '(vazio)';
  if (field === 'status') return statusLabels[value as ScheduleStatus] ?? String(value);
  if (field === 'start_date' || field === 'end_date') return formatScheduleDate(String(value));
  return String(value);
}
const codes = (list: number[]) => (list.length === 1 ? `linha ${list[0]}` : `linhas ${list.join(', ')}`);

type Changes = Record<string, unknown> & {
  fields?: Record<string, { before: unknown; after: unknown }>;
  values?: Record<string, unknown>;
  restored?: boolean;
  status?: ScheduleStatus;
  rows?: Array<{ code: number }>;
  codes?: number[];
  removed?: unknown[];
  added?: number;
};

/** Título e detalhes de um registro, em português. */
function describeAudit(item: ScheduleAudit): { title: string; details: string[] } {
  const changes = (item.changes ?? {}) as Changes;
  const where = item.row_code ? ` (linha ${item.row_code})` : '';
  switch (item.operation) {
    case 'ROW_UPDATED':
      return {
        title: `Linha alterada${where}`,
        details: Object.entries(changes.fields ?? {}).map(
          ([field, change]) => `${fieldLabel(field)}: ${fieldValue(field, change.before)} → ${fieldValue(field, change.after)}`,
        ),
      };
    case 'ROW_CREATED':
      return { title: `${changes.restored ? 'Linha restaurada' : 'Linha adicionada'}${where}`, details: [] };
    case 'ROW_DELETED': {
      const address = changes.values?.address;
      return { title: `Linha removida${where}`, details: address ? [String(address)] : [] };
    }
    case 'ROWS_STATUS_CHANGED':
      return {
        title: `Situação alterada para “${fieldValue('status', changes.status)}”`,
        details: [codes((changes.rows ?? []).map((row) => row.code))],
      };
    case 'ROWS_CLEARED':
      return { title: 'Conteúdo limpo', details: [codes((changes.rows as Array<{ code: number }> | undefined ?? []).map((row) => row.code))] };
    case 'SUGGESTION_APPLIED':
      return { title: operationLabels.SUGGESTION_APPLIED, details: changes.codes?.length ? [codes(changes.codes)] : [] };
    case 'SUGGESTION_RESTORED':
      return {
        title: operationLabels.SUGGESTION_RESTORED,
        details: [`${changes.removed?.length ?? 0} linha(s) apagada(s), ${changes.added ?? 0} endereço(s) do kick-off acrescentado(s)`],
      };
    default:
      return { title: operationLabels[item.operation] ?? item.operation, details: [] };
  }
}

/** Histórico do cronograma: quem alterou o quê e quando (substitui as versões do Netlify). */
export function ScheduleHistoryDrawer({ projectId, open, onOpenChange }: { projectId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: scheduleKeys.history(projectId, page),
    queryFn: () => scheduleApi.history(projectId, page),
    enabled: open,
  });
  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <DrawerForm open={open} onOpenChange={onOpenChange} title="Histórico do cronograma">
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
      ) : data && data.items.length ? (
        <div className="grid gap-4">
          <ol className="grid gap-3" aria-label="Alterações do cronograma">
            {data.items.map((item) => {
              const { title, details } = describeAudit(item);
              return (
                <li key={item.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="font-semibold">{title}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(item.created_at)} · {item.performed_by_name ?? 'Usuário removido'}
                  </div>
                  {details.length ? (
                    <ul className="mt-2 grid gap-0.5">
                      {details.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {totalPages > 1 ? <Pagination page={page} totalPages={totalPages} onPageChange={setPage} /> : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p>
      )}
    </DrawerForm>
  );
}
