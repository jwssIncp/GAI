import { BadRequestException, ConflictException } from '@nestjs/common';
import { isCivilDate } from '../../common/validation/civil-date';

export const SCHEDULE_PERMISSIONS = [
  {
    key: 'inventory-schedule:read',
    action: 'read',
    description: 'Consultar o cronograma do inventário e o histórico',
  },
  {
    key: 'inventory-schedule:edit',
    action: 'edit',
    description:
      'Editar o cronograma do inventário (linhas, situação, ordem e sugestão do kick-off)',
  },
] as const;
export const SCHEDULE_READ = 'inventory-schedule:read';
export const SCHEDULE_EDIT = 'inventory-schedule:edit';

/** Situações da linha, na ordem do Netlify: Aguardando, Em andamento, Concluído, Cancelado. */
export const SCHEDULE_STATUSES = [
  'waiting',
  'in_progress',
  'completed',
  'cancelled',
] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

/** Campos editáveis da linha (nome na API → limite de texto). */
export const TEXT_FIELDS = {
  client_code: 100,
  company: 200,
  address: 500,
  city: 120,
  contact: 200,
  phone: 60,
  technician: 200,
} as const;
export type TextField = keyof typeof TEXT_FIELDS;
export const NUMBER_FIELDS = ['expected_quantity', 'found_quantity'] as const;
export const DATE_FIELDS = ['start_date', 'end_date'] as const;
export const ROW_FIELDS = [
  ...(Object.keys(TEXT_FIELDS) as TextField[]),
  'state',
  ...NUMBER_FIELDS,
  ...DATE_FIELDS,
  'status',
] as const;
export type RowField = (typeof ROW_FIELDS)[number];
export type RowValues = Partial<Record<RowField, string | number | null>>;

/** Nome da coluna na API → propriedade da entidade. */
export const ENTITY_FIELD: Record<RowField, string> = {
  client_code: 'clientCode',
  company: 'company',
  address: 'address',
  state: 'state',
  city: 'city',
  expected_quantity: 'expectedQuantity',
  found_quantity: 'foundQuantity',
  start_date: 'startDate',
  end_date: 'endDate',
  contact: 'contact',
  phone: 'phone',
  technician: 'technician',
  status: 'status',
};
/** Campos apagados por "Limpar conteúdo": tudo menos situação e Código Investor. */
export const CLEARABLE_FIELDS = ROW_FIELDS.filter((f) => f !== 'status');
export const MAX_QUANTITY = 1_000_000_000;
export const MAX_ROWS = 2000;

export function invalid(message: string): never {
  throw new BadRequestException({ code: 'SCHEDULE_VALIDATION', message });
}
export function conflict(
  message = 'O cronograma foi alterado por outro usuário. Recarregue antes de salvar.',
  details?: unknown,
): never {
  throw new ConflictException({ code: 'SCHEDULE_CONFLICT', message, details });
}

/** Valida e normaliza os campos enviados (texto vazio vira nulo). */
export function normalizeValues(input: Record<string, unknown>): RowValues {
  const out: RowValues = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!(ROW_FIELDS as readonly string[]).includes(key)) continue;
    const field = key as RowField;
    if (field === 'status') {
      if (!(SCHEDULE_STATUSES as readonly unknown[]).includes(raw))
        invalid('Situação inválida');
      out.status = raw as ScheduleStatus;
      continue;
    }
    if (raw === undefined) continue;
    if (raw === null || raw === '') {
      out[field] = null;
      continue;
    }
    if ((NUMBER_FIELDS as readonly string[]).includes(field)) {
      if (
        typeof raw !== 'number' ||
        !Number.isInteger(raw) ||
        raw < 0 ||
        raw > MAX_QUANTITY
      )
        invalid('Quantidade deve ser um número inteiro, zero ou maior');
      out[field] = raw;
      continue;
    }
    if (typeof raw !== 'string') invalid(`Valor inválido em ${field}`);
    const text = raw.trim();
    if ((DATE_FIELDS as readonly string[]).includes(field)) {
      if (!isCivilDate(text)) invalid('Data inválida');
      out[field] = text;
      continue;
    }
    if (field === 'state') {
      const uf = text.toUpperCase();
      if (uf && !/^[A-Z]{2}$/.test(uf)) invalid('UF deve ter duas letras');
      out.state = uf || null;
      continue;
    }
    const max = TEXT_FIELDS[field as TextField];
    if (text.length > max)
      invalid(`O campo ${field} aceita até ${max} caracteres`);
    out[field] = text || null;
  }
  return out;
}

/** Chave de comparação de endereço, sem acentos, maiúsculas nem pontuação. */
export function addressKey(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
