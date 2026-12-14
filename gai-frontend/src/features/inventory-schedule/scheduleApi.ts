import { api } from '@/api/http';

export type ScheduleStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled';

export interface ScheduleValues {
  client_code: string | null;
  company: string | null;
  address: string | null;
  state: string | null;
  city: string | null;
  expected_quantity: number | null;
  found_quantity: number | null;
  start_date: string | null;
  end_date: string | null;
  contact: string | null;
  phone: string | null;
  technician: string | null;
  status: ScheduleStatus;
}
export type ScheduleField = Exclude<keyof ScheduleValues, 'status'>;

export interface ScheduleRow extends ScheduleValues {
  id: number;
  code: number;
  position: number;
  source_unit_id: number | null;
  revision: number;
  updated_at: string;
}

export interface ScheduleView {
  project_id: number;
  /** Revisão da lista (0 enquanto o cronograma não existe). */
  revision: number;
  updated_at: string | null;
  can_edit: boolean;
  rows: ScheduleRow[];
}

export interface ScheduleAudit {
  id: number;
  operation: string;
  row_code: number | null;
  changes: unknown;
  performed_by_id: number | null;
  performed_by_name: string | null;
  created_at: string;
}

export type Edit = Partial<Omit<ScheduleValues, 'status'>> & { status?: ScheduleStatus };

export const statusLabels: Record<ScheduleStatus, string> = {
  waiting: 'Aguardando',
  in_progress: 'Em andamento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};
export const STATUSES = Object.keys(statusLabels) as ScheduleStatus[];

export const scheduleKeys = {
  view: (projectId: number) => ['inventory-schedule', projectId] as const,
  history: (projectId: number, page: number) => ['inventory-schedule', projectId, 'history', page] as const,
};

const root = (projectId: number) => `/projects/${projectId}/inventory-schedule`;

export const scheduleApi = {
  get: (projectId: number) => api.get<ScheduleView>(root(projectId)).then((r) => r.data),
  history: (projectId: number, page: number) =>
    api
      .get<{ items: ScheduleAudit[]; total: number; page: number; page_size: number }>(`${root(projectId)}/history`, { params: { page } })
      .then((r) => r.data),
  addRows: (projectId: number, rows: Array<{ code?: number; values?: Edit }>, position?: number) =>
    api.post<{ revision: number; rows: ScheduleRow[] }>(`${root(projectId)}/rows`, { rows, position }).then((r) => r.data),
  updateRow: (projectId: number, row: Pick<ScheduleRow, 'id' | 'revision'>, values: Edit) =>
    api.patch<ScheduleRow>(`${root(projectId)}/rows/${row.id}`, { revision: row.revision, values }).then((r) => r.data),
  deleteRow: (projectId: number, row: Pick<ScheduleRow, 'id' | 'revision'>) =>
    api.delete<{ revision: number }>(`${root(projectId)}/rows/${row.id}`, { params: { revision: row.revision } }).then((r) => r.data),
  bulk: (projectId: number, action: 'status' | 'clear', rows: Array<Pick<ScheduleRow, 'id' | 'revision'>>, status?: ScheduleStatus) =>
    api
      .post<{ rows: ScheduleRow[] }>(`${root(projectId)}/rows/bulk`, { action, status, rows: rows.map(({ id, revision }) => ({ id, revision })) })
      .then((r) => r.data),
  reorder: (projectId: number, revision: number, rowIds: number[]) =>
    api.put<ScheduleView>(`${root(projectId)}/order`, { revision, row_ids: rowIds }).then((r) => r.data),
  restoreSuggestion: (projectId: number, revision: number) =>
    api.post<ScheduleView>(`${root(projectId)}/restore-suggestion`, { revision }).then((r) => r.data),
};
