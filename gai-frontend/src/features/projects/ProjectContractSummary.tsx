import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { usePermissions } from "@/features/auth/usePermissions";
import {
  contractDate,
  contractMoney,
  contractsApi,
  contractStatuses,
  clientSectorLabel,
  payerLabel,
  type Contract,
} from "@/features/contracts/contractsApi";
import { missingToActivate, paymentPlanSummary } from "./contractActivation";
import { financeSettingsApi } from "@/features/finance-settings/financeSettingsApi";

/** Contrato que representa o projeto: o mais recente que não foi arquivado. */
function mainContract(rows: Contract[]): Contract | undefined {
  return rows.find((row) => row.data.status !== "archived") ?? rows[0];
}

/**
 * Dados comerciais do projeto, só para leitura, na edição do projeto.
 * A alteração continua no contrato, que tem versões, aditivos e justificativa.
 */
export function ProjectContractSummary({ projectId }: { projectId: number }) {
  const { hasPermission } = usePermissions();
  const contracts = useQuery({
    queryKey: ["contracts", projectId],
    queryFn: () => contractsApi.list(projectId),
  });
  const settings = useQuery({
    queryKey: ["finance-settings"],
    queryFn: financeSettingsApi.overview,
    enabled: hasPermission("finance-settings:read"),
  });
  const contractsHref = `/app/projects/${projectId}/contracts`;
  const link = (label: string) => (
    <Link className="font-semibold text-primary underline" to={contractsHref}>
      {label}
    </Link>
  );

  if (contracts.isLoading)
    return (
      <p className="text-sm text-muted-foreground">
        Carregando dados comerciais…
      </p>
    );
  if (contracts.isError)
    return (
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar o contrato.{" "}
        {link("Abrir contratos do projeto")}
      </p>
    );

  const rows = contracts.data ?? [];
  const contract = mainContract(rows);
  if (!contract)
    return (
      <p className="text-sm text-muted-foreground">
        Este projeto ainda não tem contrato.{" "}
        {hasPermission("contracts:edit") ? link("Cadastrar contrato") : null}
      </p>
    );

  const d = contract.data;
  const origins = settings.data?.current?.values.commercial_origins ?? [];
  const origin = d.commercial_origin_code
    ? (origins.find((o) => o.code === d.commercial_origin_code)?.label ??
      d.commercial_origin_code)
    : (d.commercial_origin ?? "Não informada");
  const missing = missingToActivate(contract);
  const others = rows.filter(
    (row) => row.id !== contract.id && row.data.status !== "archived",
  ).length;
  const items: Array<[string, string]> = [
    ["Número", d.number],
    ["Situação", contractStatuses[d.status] ?? d.status],
    ["Data do contrato", contractDate(d.contracted_on)],
    [
      "Valor vigente",
      contractMoney(d.current_value ?? d.original_value, d.currency),
    ],
    ["Origem", origin],
    ["Segmento", d.segment || "Não informado"],
    [
      "Natureza do cliente",
      d.client_sector ? clientSectorLabel[d.client_sector] : "Não informada",
    ],
    [
      "Quantidade estimada de itens",
      d.estimated_assets != null
        ? d.estimated_assets.toLocaleString("pt-BR")
        : "Não informada",
    ],
    ["Forma de pagamento", paymentPlanSummary(d.payment_plan)],
    [
      "Despesas por conta de",
      d.expenses_paid_by ? payerLabel[d.expenses_paid_by] : "Não informado",
    ],
    [
      "Serviços",
      d.services.length
        ? [...d.services, ...(d.recurring ? ["Cliente recorrente"] : [])].join(
            ", ",
          )
        : d.recurring
          ? "Cliente recorrente"
          : "Não informados",
    ],
  ];

  return (
    <div className="grid gap-3">
      <dl
        aria-label="Dados comerciais do contrato"
        className="grid gap-3 sm:grid-cols-2"
      >
        {items.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-xl border border-border/50 bg-muted/20 p-3"
          >
            <dt className="text-xs font-semibold text-muted-foreground">
              {label}
            </dt>
            <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {missing.length ? (
        <p
          role="note"
          className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Para o contrato ficar ativo falta informar: {missing.join(", ")}.
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Alterações de valor, prazo e escopo são feitas no contrato, com versão e
        justificativa.
        {others
          ? ` O projeto tem mais ${others} contrato${others > 1 ? "s" : ""}.`
          : ""}{" "}
        {link("Abrir contratos do projeto")}
      </p>
      {hasPermission("commissions:read") &&
      hasPermission("commissions:edit") ? (
        <p className="text-sm text-muted-foreground">
          Há parceiro com comissão neste contrato?{" "}
          <Link
            className="font-semibold text-primary underline"
            to={`/app/finance/commissions?project_id=${projectId}&new=1`}
          >
            Registrar comissão de parceiro
          </Link>
        </p>
      ) : null}
    </div>
  );
}
