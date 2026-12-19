import type { WhereExpressionBuilder } from 'typeorm';
import type { CommercialFilterQueryDto } from './commercial-filters.dto';
import { invalid } from './contract.policy';
export const COMMERCIAL_FILTERS = [
  'contract_from',
  'contract_to',
  'contract_year',
  'contract_month',
  'contract_md_from',
  'contract_md_to',
  'contract_status',
  'segment',
  'contract_state',
  'client_sector',
  'recurring',
  'service',
  'assets_min',
  'assets_max',
] as const;
export function hasCommercialFilters(f: CommercialFilterQueryDto) {
  return COMMERCIAL_FILTERS.some((k) => f[k] != null);
}
export function applyCommercialFilters(
  q: WhereExpressionBuilder,
  alias: string,
  f: CommercialFilterQueryDto,
) {
  if (f.contract_from && f.contract_to && f.contract_from > f.contract_to)
    invalid('Período contratual invertido.');
  if (
    f.assets_min != null &&
    f.assets_max != null &&
    f.assets_min > f.assets_max
  )
    invalid('Faixa de bens invertida.');
  const field = (key: string) =>
    `JSON_UNQUOTE(JSON_EXTRACT(${alias}.data, '$.${key}'))`;
  for (const [filter, key] of [
    ['contract_status', 'status'],
    ['segment', 'segment'],
    ['contract_state', 'company_state'],
    ['client_sector', 'client_sector'],
  ] as const) {
    if (f[filter] != null)
      q.andWhere(`${field(key)} = :cf_${filter}`, {
        ['cf_' + filter]: f[filter],
      });
  }
  if (f.contract_from)
    q.andWhere(
      `${field('contracted_on')} >= :cf_from AND ${field('contracted_on')} != 'null'`,
      { cf_from: f.contract_from },
    );
  if (f.contract_to)
    q.andWhere(`${field('contracted_on')} <= :cf_to`, { cf_to: f.contract_to });
  // Data do contrato em texto ISO (aaaa-mm-dd): ano, mês e dia/mês sem depender do banco.
  const date = field('contracted_on');
  if (
    f.contract_year != null ||
    f.contract_month != null ||
    f.contract_md_from ||
    f.contract_md_to
  )
    q.andWhere(`${date} IS NOT NULL AND ${date} != 'null'`);
  if (f.contract_year != null)
    q.andWhere(`SUBSTRING(${date}, 1, 4) = :cf_year`, {
      cf_year: String(f.contract_year),
    });
  if (f.contract_month != null)
    q.andWhere(`CAST(SUBSTRING(${date}, 6, 2) AS UNSIGNED) = :cf_month`, {
      cf_month: f.contract_month,
    });
  const monthDay = `(CAST(SUBSTRING(${date}, 6, 2) AS UNSIGNED) * 100 + CAST(SUBSTRING(${date}, 9, 2) AS UNSIGNED))`;
  const from = f.contract_md_from ? Number(f.contract_md_from) : null;
  const to = f.contract_md_to ? Number(f.contract_md_to) : null;
  if (from != null && to != null && from > to)
    q.andWhere(`(${monthDay} >= :cf_md_from OR ${monthDay} <= :cf_md_to)`, {
      cf_md_from: from,
      cf_md_to: to,
    });
  else {
    if (from != null)
      q.andWhere(`${monthDay} >= :cf_md_from`, { cf_md_from: from });
    if (to != null) q.andWhere(`${monthDay} <= :cf_md_to`, { cf_md_to: to });
  }
  if (f.recurring)
    q.andWhere(`${field('recurring')} = :cf_recurring`, {
      cf_recurring: f.recurring,
    });
  if (f.service) {
    // Vários serviços: o contrato precisa ter todos (como no sistema anterior).
    const services = [
      ...new Set(
        f.service
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    ];
    if (services.length)
      q.andWhere(
        `JSON_CONTAINS(JSON_EXTRACT(${alias}.data, '$.services'), :cf_service)`,
        { cf_service: JSON.stringify(services) },
      );
  }
  for (const [key, op] of [
    ['assets_min', '>='],
    ['assets_max', '<='],
  ] as const) {
    if (f[key] != null)
      q.andWhere(
        `${field('estimated_assets')} != 'null' AND CAST(${field('estimated_assets')} AS UNSIGNED) ${op} :cf_${key}`,
        { ['cf_' + key]: f[key] },
      );
  }
  return q;
}
