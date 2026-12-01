/**
 * Forma usada para comparar descrições com o catálogo: espaços colapsados,
 * sem acentos e em minúsculas ("Cadeira  Giratória" = "cadeira giratoria").
 */
export function normalizeCatalogDescription(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
