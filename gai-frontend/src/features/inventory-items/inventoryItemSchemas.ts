import { z } from 'zod';

const optionalText = z.string().trim().transform((value) => (value ? value : undefined)).optional();
const optionalMoney = z
  .string()
  .trim()
  .transform((value) => (value ? value.replace(',', '.') : undefined))
  .pipe(z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, 'Valor deve ter até 2 casas decimais').optional());
const optionalYear = z
  .string()
  .trim()
  .transform((value) => (value ? Number(value) : undefined))
  .pipe(z.number().int().min(1900, 'Ano mínimo 1900').max(2100, 'Ano máximo 2100').optional());

export const inventoryItemFormSchema = z.object({
  external_item_id: optionalText,
  sequence: optionalText,
  old_plate: optionalText,
  old_plate_2: optionalText,
  new_plate: optionalText,
  unit_text: optionalText,
  address_text: optionalText,
  location_text: optionalText,
  description: z.string().trim().min(1, 'Informe a descrição do item').optional(),
  brand: optionalText,
  model: optionalText,
  serial_number: optionalText,
  capacity: optionalText,
  year: optionalYear,
  notes: optionalText,
  source: optionalText,
  used_value: optionalMoney,
  new_value: optionalMoney,
  status: z.enum(['pending', 'evaluated', 'divergent', 'not_found', 'duplicated']).optional(),
});

export type InventoryItemFormValues = z.input<typeof inventoryItemFormSchema>;
export const inventoryItemStatuses = ['pending', 'evaluated', 'divergent', 'not_found', 'duplicated', 'removed', 'inactive'] as const;
/** Situações escolhidas no formulário; desativar tem ação própria e "removido" vem da importação. */
export const editableInventoryItemStatuses = ['pending', 'evaluated', 'divergent', 'not_found', 'duplicated'] as const;

/** Rótulos em português dos status do item (filtro, formulário e tabela). */
export const inventoryItemStatusLabels: Record<(typeof inventoryItemStatuses)[number], string> = {
  pending: 'Pendente',
  evaluated: 'Avaliado',
  divergent: 'Divergente',
  not_found: 'Não encontrado',
  duplicated: 'Duplicado',
  removed: 'Removido',
  inactive: 'Inativo',
};
