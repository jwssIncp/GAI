import type {
  Contract,
  ContractPaymentPlan,
} from "@/features/contracts/contractsApi";

/** O que o contrato precisa para sair de rascunho (mesma regra do servidor). */
const requiredToActivate = [
  ["contracted_on", "data do contrato"],
  ["starts_on", "início da vigência"],
  ["ends_on", "fim da vigência"],
  ["original_value", "valor"],
] as const;

export function missingToActivate(contract: Contract): string[] {
  if (contract.data.status !== "draft") return [];
  return requiredToActivate
    .filter(([key]) => contract.data[key] == null || contract.data[key] === "")
    .map(([, label]) => label);
}

export function paymentPlanSummary(plan?: ContractPaymentPlan | null): string {
  if (!plan) return "Não informada";
  const count = `${plan.installments} parcela${plan.installments > 1 ? "s" : ""}`;
  if (plan.mode === "equal")
    return plan.installments > 1 ? `${count} iguais` : count;
  const parts = (plan.percentages ?? []).map(
    (pct) => `${pct.replace(".", ",").replace(/,00$/, "")}%`,
  );
  return parts.length ? `${count}: ${parts.join(" · ")}` : count;
}
