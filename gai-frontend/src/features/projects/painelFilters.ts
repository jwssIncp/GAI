import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/http";

/** Filtros do Painel Geral pelo contrato, como enviados à API (lista, KPIs e dashboard). */
export type CommercialFilterKey =
  | "contract_year"
  | "contract_month"
  | "contract_md_from"
  | "contract_md_to"
  | "contract_from"
  | "contract_to"
  | "segment"
  | "contract_state"
  | "client_sector"
  | "service"
  | "assets_min"
  | "assets_max";

/** Atalhos de período do sistema anterior, em todos os anos. */
export type PeriodCut = "prev" | "today" | "3m";

/** Parâmetros do endereço que guardam os filtros pelo contrato (o atalho fica em `corte`). */
export const commercialUrlKeys = [
  "contract_year",
  "contract_month",
  "contract_from",
  "contract_to",
  "segment",
  "contract_state",
  "client_sector",
  "service",
  "assets_min",
  "assets_max",
  "corte",
] as const;

export const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const monthDay = (date: Date) => (date.getMonth() + 1) * 100 + date.getDate();
const dayLabel = (date: Date) =>
  `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;

/**
 * Janela de dia e mês do atalho, válida em todos os anos (como no sistema anterior):
 * - "Até dd/mm": até o último dia do mês anterior;
 * - "Até data atual": até o dia e mês de hoje;
 * - "Últimos 3 meses": os 3 meses encerrados no último dia do mês anterior.
 */
export function periodCut(cut: PeriodCut, today = new Date()) {
  const end = new Date(today.getFullYear(), today.getMonth(), 0);
  if (cut === "today")
    return { to: monthDay(today), label: "Até data atual", hint: "" };
  if (cut === "prev")
    return {
      to: monthDay(end),
      label: `Até ${dayLabel(end)}`,
      hint: "Contratos até o último dia do mês anterior, em todos os anos",
    };
  const start = new Date(today.getFullYear(), today.getMonth() - 3, 1);
  return {
    from: monthDay(start),
    to: monthDay(end),
    label: "Últimos 3 meses",
    hint: `Contratos de ${dayLabel(start)} a ${dayLabel(end)}, em todos os anos`,
  };
}

const positive = (value: string | null) =>
  value && /^\d+$/.test(value) ? value : undefined;

/** Lê do endereço os filtros pelo contrato e monta os parâmetros da API. */
export function commercialFiltersFrom(
  params: URLSearchParams,
  today = new Date(),
): Partial<Record<CommercialFilterKey, string>> {
  const out: Partial<Record<CommercialFilterKey, string>> = {};
  const year = positive(params.get("contract_year"));
  if (year && year.length === 4) out.contract_year = year;
  const month = positive(params.get("contract_month"));
  if (month && Number(month) >= 1 && Number(month) <= 12)
    out.contract_month = month;
  for (const key of ["contract_from", "contract_to"] as const) {
    const value = params.get(key);
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) out[key] = value;
  }
  for (const key of ["segment", "contract_state", "service"] as const) {
    const value = params.get(key)?.trim();
    if (value) out[key] = value;
  }
  const sector = params.get("client_sector");
  if (sector === "public" || sector === "private") out.client_sector = sector;
  for (const key of ["assets_min", "assets_max"] as const) {
    const value = positive(params.get(key));
    if (value) out[key] = value;
  }
  const cut = params.get("corte");
  if (cut === "prev" || cut === "today" || cut === "3m") {
    const window = periodCut(cut, today);
    if ("from" in window && window.from)
      out.contract_md_from = String(window.from);
    out.contract_md_to = String(window.to);
  }
  return out;
}

export interface PainelFilterOptions {
  years: number[];
  segments: string[];
  states: string[];
}

export const allStates =
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  );

/** Anos, segmentos e UFs que existem nos contratos da organização. */
export function usePainelFilterOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["organization-overview", "filter-options"],
    queryFn: () =>
      api
        .get<PainelFilterOptions>("/organization-overview/filter-options")
        .then((r) => r.data),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
}
