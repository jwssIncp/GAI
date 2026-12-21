import type { ProjectOpenReason, ProjectType } from "@/types/api";
import { formatDate } from "@/utils/format";

// A planned DATE is a civil date, not an instant in UTC.
export function formatProjectDate(value?: string | null) {
  if (!value) return "-";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
  return formatDate(value);
}

export const projectTypeLabels: Record<ProjectType, string> = {
  inventory: "Inventário patrimonial",
  valuation: "Avaliação patrimonial",
  inventory_valuation: "Inventário e avaliação",
  reconciliation: "Conciliação patrimonial",
  regularization: "Regularização patrimonial",
  other: "Outro",
};
export const projectSelectClass =
  "min-h-11 w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60";

/** "Motivo (se em aberto)": em que etapa o projeto ainda está. */
export const projectOpenReasonLabels: Record<ProjectOpenReason, string> = {
  field_planning: "Planejamento campo",
  field: "Campo",
  reconciliation_valuation: "Conciliação / Avaliação",
  client_sanitation: "Cliente / Saneamento",
  report_draft: "Laudo minuta",
  report_final: "Laudo final",
};

/** Unidades da federação, para a UF do contrato. */
export const brazilianStates = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;
