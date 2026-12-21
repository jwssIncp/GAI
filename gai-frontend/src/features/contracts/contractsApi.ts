import { api } from "@/api/http";
import { formatCurrency } from "@/utils/format";
export const commercialFilterKeys = [
  "contract_from",
  "contract_to",
  "contract_status",
  "segment",
  "contract_state",
  "client_sector",
  "recurring",
  "service",
  "assets_min",
  "assets_max",
];
export const contractStatuses: Record<string, string> = {
  draft: "Rascunho",
  active: "Ativo",
  suspended: "Suspenso",
  completed: "Concluído",
  cancelled: "Cancelado",
  archived: "Arquivado",
};
export type Payer = "client" | "company";
/** Natureza do cliente contratante. */
export type ClientSector = "public" | "private";
export const clientSectorLabel: Record<ClientSector, string> = {
  public: "Pública",
  private: "Privada",
};
export const payerLabel: Record<Payer, string> = {
  client: "Cliente (reembolsável)",
  company: "Empresa (não reembolsável)",
};
export type ContractPaymentPlan = {
  mode: "equal" | "percentages";
  installments: number;
  percentages?: string[] | null;
};
/** Divisão igual em centésimos; o resto vai para a última parcela (ex.: 33,33 / 33,33 / 33,34). */
export function equalPercentages(count: number): string[] {
  const n = Math.max(1, Math.trunc(count));
  const base = Math.floor(10000 / n);
  return Array.from({ length: n }, (_, index) => {
    const cents = index === n - 1 ? 10000 - base * (n - 1) : base;
    return (cents / 100).toFixed(2);
  });
}
/** Soma dos percentuais em centésimos (inteiros, sem erro de ponto flutuante); inválido = NaN. */
export function percentSumCents(values: string[]): number {
  return values.reduce((sum, value) => {
    const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(value.trim());
    if (!match) return Number.NaN;
    return sum + Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  }, 0);
}
/** Monta a forma de pagamento a partir do formulário; vazio = não informada. */
export function paymentPlanFromForm(
  mode: string,
  installments: string,
  percentages: string[],
): ContractPaymentPlan | null {
  if (!mode) return null;
  const count = Number(installments || "1");
  if (mode === "equal") return { mode: "equal", installments: count };
  return {
    mode: "percentages",
    installments: count,
    percentages: percentages.map((item) => item.trim().replace(",", ".")),
  };
}
export interface ContractData {
  number: string;
  company_id: number;
  contracted_on: string | null;
  starts_on: string | null;
  ends_on: string | null;
  original_value: string | null;
  currency: string;
  contracting_type: string | null;
  segment: string | null;
  /** Natureza do cliente: pública ou privada. */
  client_sector?: ClientSector | null;
  commercial_origin: string | null;
  /** Código da origem comercial (lista dos parâmetros financeiros). */
  commercial_origin_code?: string | null;
  /** Despesas reembolsáveis por conta de. */
  expenses_paid_by?: Payer | null;
  /** Plaquetas por conta de. */
  tags_paid_by?: Payer | null;
  payment_plan?: ContractPaymentPlan | null;
  recurring: boolean | null;
  services: string[];
  estimated_assets: number | null;
  scope: string | null;
  commercial_terms: string | null;
  /** Ano de referência do contrato ("Ano" do cadastro). */
  year?: number | null;
  /** UF do contrato. */
  state?: string | null;
  /** Local da vistoria (cidade/UF). */
  survey_location?: string | null;
  /** Comissão de parceiro: sim ou não. */
  partner_commission?: "yes" | "no" | null;
  /** Quantidade de meses orçados ("Qtde. meses orçado"). */
  budgeted_months?: number | null;
  status: string;
}
export interface ContractSnapshot extends ContractData {
  current_value: string | null;
  current_ends_on: string | null;
  current_scope: string | null;
  company_name: string;
  company_state: string | null;
  amendment_installments?: Record<string, number>;
}
export interface Contract {
  id: number;
  projectId: number;
  revision: number;
  data: ContractSnapshot;
}
export interface ContractVersion {
  id: number;
  revision: number;
  operation: string;
  reason: string;
  actorId: number;
  /** Nome de quem registrou (nulo: usuário removido). */
  actor_name?: string | null;
  recordedAt: string;
  data: ContractSnapshot;
}
export interface Amendment {
  id: number;
  identifier: string;
  datedOn: string;
  type: string;
  valueDelta: string | null;
  endsOn: string | null;
  scope: string | null;
  reason: string;
  actorId: number;
  /** Nome de quem registrou (nulo: usuário removido). */
  actor_name?: string | null;
  revision: number;
}
export interface ContractDetail extends Contract {
  versions: ContractVersion[];
  amendments: Amendment[];
}
export const contractsApi = {
  list: (p: number) =>
    api.get<Contract[]>(`/projects/${p}/contracts`).then((r) => r.data),
  get: (p: number, id: number) =>
    api
      .get<ContractDetail>(`/projects/${p}/contracts/${id}`)
      .then((r) => r.data),
  create: (p: number, data: ContractData) =>
    api.post<Contract>(`/projects/${p}/contracts`, data).then((r) => r.data),
  edit: (
    p: number,
    id: number,
    data: ContractData & { revision: number; reason: string },
  ) =>
    api
      .patch<Contract>(`/projects/${p}/contracts/${id}`, data)
      .then((r) => r.data),
  amend: (p: number, id: number, data: object) =>
    api.post(`/projects/${p}/contracts/${id}/amendments`, data),
  archive: (
    p: number,
    id: number,
    data: { revision: number; reason: string },
  ) => api.post(`/projects/${p}/contracts/${id}/archive`, data),
  /** Segmentos já usados nos contratos da organização, uma grafia por segmento. */
  segmentOptions: (organizationId?: number) =>
    api
      .get<{ segments: string[] }>("/contracts/segment-options", {
        params: organizationId ? { organization_id: organizationId } : {},
      })
      .then((r) => r.data.segments),
};
export const contractMoney = (value: string | null, currency: string) =>
  value == null
    ? "Não informado"
    : formatCurrency(value, currency);
export const contractDate = (value?: string | null) =>
  value ? value.slice(0, 10).split("-").reverse().join("/") : "Não informada";
