import {
  paymentPlanFromForm,
  type Contract,
  type ContractData,
  type ClientSector,
  type Payer,
} from "@/features/contracts/contractsApi";

/** Dados comerciais informados no cadastro: viram o contrato do projeto. */
export type ProjectContractDraft = Omit<
  ContractData,
  "number" | "company_id" | "currency" | "status" | "commercial_origin"
> & { number?: string | null };

/** Serviços e conformidade, como no cadastro do Netlify. */
export const projectServiceOptions = [
  "Vistoria",
  "Inventário",
  "Conciliação",
  "CPC 27",
  "CPC 46",
  "CPC 01",
] as const;

/** Lê os dados comerciais do formulário (campos não controlados). */
export function contractDraftFromForm(
  form: HTMLFormElement,
): ProjectContractDraft {
  const values = new FormData(form);
  const text = (key: string) => String(values.get(key) ?? "").trim();
  const nullable = (key: string) => text(key) || null;
  const integer = (key: string) =>
    text(key) === "" ? null : Number(text(key));
  return {
    number: nullable("contract_number"),
    year: integer("contract_year"),
    state: nullable("contract_state"),
    survey_location: nullable("contract_survey_location"),
    partner_commission: nullable("contract_partner_commission") as
      "yes" | "no" | null,
    contracted_on: nullable("contract_contracted_on"),
    starts_on: nullable("contract_starts_on"),
    ends_on: nullable("contract_ends_on"),
    original_value: nullable("contract_original_value"),
    contracting_type: null,
    segment: nullable("contract_segment"),
    client_sector: nullable("contract_client_sector") as ClientSector | null,
    commercial_origin_code: nullable("contract_origin_code"),
    expenses_paid_by: nullable("contract_expenses_paid_by") as Payer | null,
    tags_paid_by: nullable("contract_tags_paid_by") as Payer | null,
    payment_plan: paymentPlanFromForm(
      text("plan_mode"),
      text("plan_installments"),
      values.getAll("plan_pct").map(String),
    ),
    recurring: values.get("contract_recurring") ? true : null,
    services: values.getAll("contract_service").map(String),
    estimated_assets: integer("contract_estimated_assets"),
    budgeted_months: integer("contract_budgeted_months"),
    scope: null,
    commercial_terms: null,
  };
}

/** O que o usuário consegue alterar no cadastro, para saber se o contrato mudou. */
function comparable(draft: Partial<ProjectContractDraft>) {
  const money = (value?: string | null) =>
    value == null || value === "" ? null : Number(value).toFixed(2);
  const plan = draft.payment_plan
    ? {
        mode: draft.payment_plan.mode,
        installments: draft.payment_plan.installments,
        percentages:
          draft.payment_plan.mode === "percentages"
            ? (draft.payment_plan.percentages ?? []).map((value) =>
                Number(value).toFixed(2),
              )
            : null,
      }
    : null;
  return JSON.stringify([
    draft.year ?? null,
    draft.state ?? null,
    draft.survey_location?.trim() || null,
    draft.partner_commission ?? null,
    draft.contracted_on ?? null,
    draft.starts_on ?? null,
    draft.ends_on ?? null,
    money(draft.original_value),
    draft.segment?.trim() || null,
    draft.client_sector ?? null,
    draft.commercial_origin_code ?? null,
    draft.expenses_paid_by ?? null,
    draft.tags_paid_by ?? null,
    plan,
    draft.recurring ? true : null,
    [...(draft.services ?? [])].sort(),
    draft.estimated_assets ?? null,
    draft.budgeted_months ?? null,
  ]);
}

/** Verdadeiro quando o formulário traz dados comerciais diferentes dos gravados. */
export function contractChanged(
  draft: ProjectContractDraft,
  saved: Partial<ProjectContractDraft>,
) {
  return comparable(draft) !== comparable(saved);
}

/** Verdadeiro quando algum dado comercial foi informado. */
export function contractFilled(draft: ProjectContractDraft) {
  return comparable(draft) !== comparable({ services: [] });
}

/** Contrato que representa o projeto: o mais recente que não foi arquivado. */
export function mainContract(rows: Contract[]): Contract | null {
  return rows.find((row) => row.data.status !== "archived") ?? null;
}
