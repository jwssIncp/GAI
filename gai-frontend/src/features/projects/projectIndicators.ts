import { useQuery } from "@tanstack/react-query";
import { projectsApi } from "@/api/endpoints";

/** Indicadores do Resumo; cada grupo vem nulo sem a permissão do módulo de origem. */
export type ProjectRegistrationIndicators = {
  addresses: { count: number } | null;
  inventory: {
    located_items: number;
    completion_pct: string | null;
    fair_value: string | null;
    valued_items: number;
  } | null;
  technicians: {
    expenses: string;
    pct: string | null;
    pct_alert: boolean;
    alert_pct: string | null;
  } | null;
  expenses: { non_reimbursable: string; unclassified: number } | null;
  budget: {
    settings_missing: boolean;
    inventory: string | null;
    expenses: string | null;
    daily_rate: string | null;
    items_per_day: number | null;
    expenses_pct: string | null;
  } | null;
};

export function useProjectIndicators(projectId: number) {
  return useQuery({
    queryKey: ["projects", "registration-indicators", projectId],
    queryFn: () => projectsApi.registrationIndicators(projectId),
  });
}

/** Mês médio usado pelo Netlify para converter dias em meses. */
const DAYS_PER_MONTH = 30.4375;

/** Dias corridos entre duas datas civis (AAAA-MM-DD; o resto é ignorado). */
export function daysBetween(from?: string | null, to?: string | null) {
  if (!from || !to) return null;
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

/** Dias em campo: fim − início do inventário + 1 (os dois dias contam). */
export function fieldDays(start?: string | null, end?: string | null) {
  const days = daysBetween(start, end);
  return days == null || days < 0 ? null : days + 1;
}

/** Meses entre duas datas, com uma casa decimal. */
export function monthsBetween(from?: string | null, to?: string | null) {
  const days = daysBetween(from, to);
  return days == null || days < 0 ? null : days / DAYS_PER_MONTH;
}

/** "12,5" — uma casa, vírgula decimal. */
export function formatOneDecimal(value: number | string | null | undefined) {
  if (value == null || value === "") return null;
  return Number(value).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}
