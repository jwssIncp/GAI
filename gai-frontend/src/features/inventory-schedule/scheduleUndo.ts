import type { Edit, ScheduleRow, ScheduleValues } from './scheduleApi';

/**
 * Passos de Desfazer/Refazer. As linhas são identificadas pelo Código Investor, que é fixo:
 * uma linha removida e depois restaurada volta com o mesmo código (e outro id).
 */
export type UndoStep =
  | { kind: 'update'; code: number; values: Edit }
  | { kind: 'add'; rows: Array<{ code: number; values: Edit }>; position?: number }
  | { kind: 'delete'; codes: number[] }
  | { kind: 'order'; codes: number[] };

export interface UndoEntry {
  label: string;
  undo: UndoStep[];
  redo: UndoStep[];
}

/** Até 60 passos, como no Netlify. */
export const UNDO_LIMIT = 60;

export const VALUE_FIELDS: Array<keyof ScheduleValues> = [
  'client_code',
  'company',
  'address',
  'state',
  'city',
  'expected_quantity',
  'found_quantity',
  'start_date',
  'end_date',
  'contact',
  'phone',
  'technician',
  'status',
];

/** Todos os valores da linha (para recriá-la ou voltar um "Limpar conteúdo"). */
export function valuesOf(row: ScheduleRow): Edit {
  return Object.fromEntries(VALUE_FIELDS.map((field) => [field, row[field]])) as Edit;
}

/** Só os campos de `values`, com o valor atual da linha (o "antes" de uma alteração). */
export function beforeOf(row: ScheduleRow, values: Edit): Edit {
  return Object.fromEntries(Object.keys(values).map((field) => [field, row[field as keyof ScheduleValues]])) as Edit;
}

/** Ordem desejada (por código) convertida em ids das linhas atuais; códigos que sumiram são ignorados e linhas novas vão para o fim. */
export function orderIds(rows: ScheduleRow[], codes: number[]): number[] {
  const byCode = new Map(rows.map((row) => [row.code, row.id]));
  const ids = codes.map((code) => byCode.get(code)).filter((id): id is number => id !== undefined);
  const rest = rows.filter((row) => !ids.includes(row.id)).map((row) => row.id);
  return [...ids, ...rest];
}

/** Nova ordem ao soltar `dragged` antes ou depois de `target`. */
export function moveRow(rows: ScheduleRow[], draggedId: number, targetId: number, after: boolean): ScheduleRow[] {
  const dragged = rows.find((row) => row.id === draggedId);
  if (!dragged || draggedId === targetId) return rows;
  const rest = rows.filter((row) => row.id !== draggedId);
  const index = rest.findIndex((row) => row.id === targetId);
  if (index < 0) return rows;
  rest.splice(after ? index + 1 : index, 0, dragged);
  return rest;
}

/** Linhas coladas: uma por linha do texto, sem a última vazia que o Excel deixa. */
export function pastedLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}
