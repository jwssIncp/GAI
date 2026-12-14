/** Colunas que podem ser reordenadas por arraste (Ações fica sempre no fim). */
export const COLUMN_KEYS = ['num', 'ok', 'item', 'grupo', 'resposta', 'obs'] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];
export const columnLabels: Record<ColumnKey, string> = {
  num: 'Nº',
  ok: 'Realizado',
  item: 'Item',
  grupo: 'Grupo',
  resposta: 'Resposta',
  obs: 'Observações',
};
/** Ordem salva válida: as mesmas seis colunas, sem repetição. */
export function isColumnOrder(value: unknown): value is ColumnKey[] {
  return (
    Array.isArray(value) &&
    value.length === COLUMN_KEYS.length &&
    COLUMN_KEYS.every((key) => value.includes(key))
  );
}
