import type { ScheduleField, ScheduleRow } from './scheduleApi';

export type ColumnKind = 'text' | 'number' | 'date' | 'state';
export interface ScheduleColumn {
  key: ScheduleField;
  label: string;
  kind: ColumnKind;
  width: number;
}

/** Colunas editáveis, na ordem do Netlify (Código Investor, seleção e ✕ ficam à parte). */
export const SCHEDULE_COLUMNS: ScheduleColumn[] = [
  { key: 'client_code', label: 'Código Cliente', kind: 'text', width: 120 },
  { key: 'company', label: 'Empresa', kind: 'text', width: 180 },
  { key: 'address', label: 'Endereço', kind: 'text', width: 260 },
  { key: 'state', label: 'UF', kind: 'state', width: 60 },
  { key: 'city', label: 'Cidade', kind: 'text', width: 140 },
  { key: 'expected_quantity', label: 'Quantidade prevista', kind: 'number', width: 110 },
  { key: 'found_quantity', label: 'Quantidade encontrada', kind: 'number', width: 120 },
  { key: 'start_date', label: 'Data início', kind: 'date', width: 110 },
  { key: 'end_date', label: 'Data final', kind: 'date', width: 110 },
  { key: 'contact', label: 'Contato', kind: 'text', width: 160 },
  { key: 'phone', label: 'Telefone', kind: 'text', width: 130 },
  { key: 'technician', label: 'Técnico Investor', kind: 'text', width: 160 },
];
export const MIN_COLUMN_WIDTH = 46;
export const CODE_COLUMN_WIDTH = 96;

const pad = (n: number) => String(n).padStart(2, '0');
function validCivil(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/**
 * Data digitada ou colada: dd/mm/aaaa (ou dd/mm/aa), aaaa-mm-dd ou o número de série do
 * Excel, como no Netlify. Devolve aaaa-mm-dd, ou nulo se não for uma data válida.
 */
export function parseDate(text: string): string | null {
  const value = text.trim();
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(value);
  if (match) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
    return validCivil(year, Number(match[2]), Number(match[1]));
  }
  match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  if (match) return validCivil(Number(match[1]), Number(match[2]), Number(match[3]));
  if (/^\d{4,5}$/.test(value)) {
    // Série do Excel: dias desde 30/12/1899.
    const date = new Date(Date.UTC(1899, 11, 30) + Number(value) * 86_400_000);
    return validCivil(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  return null;
}

export function formatScheduleDate(value: string | null) {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Quantidade: inteiro não negativo; aceita separador de milhar ("1.250"). */
export function parseQuantity(text: string): number | null {
  const value = text.trim().replace(/\.(?=\d{3}(\D|$))/g, '');
  return /^\d{1,10}$/.test(value) ? Number(value) : null;
}

/** Texto exibido na célula. */
export function displayValue(row: ScheduleRow, column: ScheduleColumn): string {
  const value = row[column.key];
  if (value === null || value === undefined) return '';
  if (column.kind === 'date') return formatScheduleDate(value as string);
  if (column.kind === 'number') return (value as number).toLocaleString('pt-BR');
  return String(value);
}

export type ParsedCell = { ok: true; value: string | number | null } | { ok: false; message: string };

/** Converte o texto da célula no valor da API (vazio = nulo). */
export function parseCell(column: ScheduleColumn, text: string): ParsedCell {
  const value = text.trim();
  if (!value) return { ok: true, value: null };
  if (column.kind === 'number') {
    const n = parseQuantity(value);
    return n === null ? { ok: false, message: `${column.label}: informe um número inteiro.` } : { ok: true, value: n };
  }
  if (column.kind === 'date') {
    const d = parseDate(value);
    return d === null ? { ok: false, message: `${column.label}: informe a data como dd/mm/aaaa.` } : { ok: true, value: d };
  }
  if (column.kind === 'state') {
    const uf = value.toUpperCase();
    return /^[A-Z]{2}$/.test(uf) ? { ok: true, value: uf } : { ok: false, message: 'UF: informe a sigla com 2 letras.' };
  }
  return { ok: true, value };
}

/** Chave de busca sem acentos e sem diferença de maiúsculas. */
export function searchKey(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
/** Ordenação da coluna: quantidades como número, o resto como texto (vazios no fim). */
export function compareRows(a: ScheduleRow, b: ScheduleRow, key: ScheduleField | 'code', direction: 'asc' | 'desc') {
  const x = a[key];
  const y = b[key];
  if (x === null || x === '') return y === null || y === '' ? 0 : 1;
  if (y === null || y === '') return -1;
  const result = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
  return direction === 'asc' ? result : -result;
}
