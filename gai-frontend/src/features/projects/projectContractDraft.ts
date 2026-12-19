import {
  paymentPlanFromForm,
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

/** Lê a seção comercial do formulário (campos não controlados). */
export function contractDraftFromForm(
  form: HTMLFormElement,
): ProjectContractDraft {
  const values = new FormData(form);
  const text = (key: string) => String(values.get(key) ?? "").trim();
  const nullable = (key: string) => text(key) || null;
  return {
    number: nullable("contract_number"),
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
    estimated_assets:
      text("contract_estimated_assets") === ""
        ? null
        : Number(text("contract_estimated_assets")),
    scope: null,
    commercial_terms: null,
  };
}
