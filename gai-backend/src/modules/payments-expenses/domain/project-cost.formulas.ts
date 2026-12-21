import { COUNTED_EXPENSE } from './expense.formulas';
import { PaymentStatus } from './enums/payment-status.enum';
import { fromCents, percentOf, toCents } from './remuneration.formulas';

/** Decimal do banco (texto no MySQL, número no SQLite) para "0.00", sem ponto flutuante. */
export const money = (value: string | number | null | undefined): string => {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(String(value ?? 0).trim());
  if (!match) throw new Error(`Valor monetário inválido: ${String(value)}`);
  return fromCents(
    toCents(`${match[1]}.${(match[2] ?? '').padEnd(2, '0').slice(0, 2)}`),
  );
};

export interface ProjectCostInput {
  contracts: Array<{
    status: string;
    current_value?: string | null;
    original_value?: string | null;
  }>;
  expenses: Array<{
    status: string;
    deletedAt?: Date | null;
    expenseType?: string | null;
    amount: string | number;
  }>;
  payments: Array<{ status: PaymentStatus; finalAmount: string | number }>;
  /** Limite de alerta de % de despesas com técnicos (parâmetros financeiros). */
  alertPct: string | null;
}

/**
 * Custos do projeto, regra única da Remuneração e do Resumo do projeto:
 * - valor do contrato: soma dos contratos vivos (vigente, ou original sem aditivo);
 * - despesas não reembolsáveis: despesas contadas do tipo "non_reimbursable";
 * - despesas com técnicos: Σ valor final das diárias, sem as canceladas;
 * - % técnicos sobre o contrato e sobre o contrato líquido, com o alerta do parâmetro.
 */
export function projectCostFigures(input: ProjectCostInput) {
  const live = input.contracts.filter(
    (contract) => !['cancelled', 'archived'].includes(contract.status),
  );
  const contractValue = live.reduce(
    (sum, contract) =>
      sum + toCents(money(contract.current_value ?? contract.original_value)),
    0n,
  );
  const counted = input.expenses.filter(
    (expense) => COUNTED_EXPENSE(expense.status) && !expense.deletedAt,
  );
  const nonReimbursable = counted
    .filter((expense) => expense.expenseType === 'non_reimbursable')
    .reduce((sum, expense) => sum + toCents(money(expense.amount)), 0n);
  const unclassified = counted.filter((expense) => !expense.expenseType).length;
  const agentsCost = input.payments
    .filter((payment) => payment.status !== PaymentStatus.CANCELLED)
    .reduce((sum, payment) => sum + toCents(money(payment.finalAmount)), 0n);
  const net = contractValue - nonReimbursable;
  const technicianPct = percentOf(
    fromCents(agentsCost),
    fromCents(contractValue),
  );
  const netPct =
    net > 0n && agentsCost > 0n
      ? percentOf(fromCents(agentsCost), fromCents(net))
      : null;
  const over = (pct: string | null) =>
    pct !== null &&
    input.alertPct !== null &&
    toCents(pct) > toCents(input.alertPct);
  return {
    contract_value: fromCents(contractValue),
    non_reimbursable_expenses: fromCents(nonReimbursable),
    unclassified_expenses: unclassified,
    net_contract_value: fromCents(net),
    agents_cost: fromCents(agentsCost),
    technician_pct: technicianPct,
    technician_pct_alert: over(technicianPct),
    net_pct: netPct,
    net_pct_alert: over(netPct),
  };
}
