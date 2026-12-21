import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import { ApiError } from "@/api/http";
import { EmptyState, ErrorState, LoadingState } from "@/components/base/States";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { StatusBadge } from "@/components/base/StatusBadge";
import { PermissionGate } from "@/features/auth/PermissionGate";
import { usePermissions } from "@/features/auth/usePermissions";
import {
  contractsApi,
  payerLabel,
  type Contract,
} from "@/features/contracts/contractsApi";
import { ProjectFieldAgentsPanel } from "@/features/field-agents/ProjectFieldAgentsPanel";
import { financeSettingsApi } from "@/features/finance-settings/financeSettingsApi";
import { cn } from "@/utils/cn";
import { formatDateTime, formatMoney } from "@/utils/format";
import type { Project } from "@/types/api";
import { ProjectLifecycleActions } from "./ProjectLifecycleActions";
import { ProjectRegistrationHistory } from "./ProjectRegistrationDetails";
import { ProjectUnitsPanel } from "./ProjectUnitsPanel";
import { mainContract, projectServiceOptions } from "./projectContractDraft";
import {
  formatProjectDate,
  projectOpenReasonLabels,
  projectTypeLabels,
} from "./projectFields";
import { canMutateProjectOperations } from "./projectLifecycle";
import { projectTabAlerts } from "./projectNavigation";
import { useProject, useProjectDashboard } from "./projectQueries";
import {
  fieldDays,
  formatOneDecimal,
  monthsBetween,
  useProjectIndicators,
} from "./projectIndicators";

/**
 * Resumo do projeto: só os dados cadastrais, no padrão da aba Projetos do
 * Netlify (linha do projeto + detalhe). Indicadores ficam no Dashboard e cada
 * operação no seu módulo. Com a âncora #inventariantes a mesma rota é a aba
 * "Equipe de campo".
 */
export function ProjectSummaryPage() {
  const projectId = Number(useParams().projectId);
  const project = useProject(
    Number.isFinite(projectId) ? projectId : undefined,
  );
  const { hash } = useLocation();
  const data = project.data;
  const fieldTeam = hash === "#inventariantes";

  return (
    <PageContainer>
      <PageHeader
        title={data?.name ?? "Projeto"}
        description={
          fieldTeam
            ? "Inventariantes vinculados a este projeto."
            : "Dados cadastrais do projeto."
        }
        action={data && !fieldTeam ? <ProjectActions project={data} /> : null}
      />
      {project.isLoading ? <LoadingState label="Carregando projeto" /> : null}
      {project.isError ? (
        <ProjectError
          error={project.error}
          onRetry={() => void project.refetch()}
        />
      ) : null}
      {!project.isLoading && !project.isError && !data ? (
        <EmptyState
          title="Projeto não encontrado"
          description="O projeto solicitado não existe ou não está disponível para este usuário."
        />
      ) : null}
      {data && fieldTeam ? (
        <PermissionGate permissions={["project-field-agents:read"]}>
          <ProjectFieldAgentsPanel project={data} />
        </PermissionGate>
      ) : null}
      {data && !fieldTeam ? (
        <div className="grid gap-6">
          <ProjectOverview project={data} />
          <ProjectIndicators project={data} />
          <PermissionGate permissions={["project-units:read"]}>
            <ProjectUnitsPanel project={data} />
          </PermissionGate>
          <ProjectMoreDetails project={data} />
          <ProjectModules projectId={data.id} />
          <ProjectRegistrationHistory project={data} />
        </div>
      ) : null}
    </PageContainer>
  );
}

function ProjectActions({ project }: { project: Project }) {
  const location = useLocation();
  const back = encodeURIComponent(
    location.pathname + location.search + location.hash,
  );
  return (
    <div className="flex flex-wrap gap-2">
      {canMutateProjectOperations(project.status) ? (
        <PermissionGate permissions={["projects:update"]}>
          <Link
            className="inline-flex h-10 items-center justify-center rounded-lg border border-border/70 bg-card/80 px-4 text-sm font-semibold text-foreground shadow-panel transition hover:border-primary/25 hover:bg-primary-subtle hover:text-primary"
            to={`/app/projects?edit=${project.id}&return_to=${back}`}
          >
            Editar projeto
          </Link>
        </PermissionGate>
      ) : null}
      <ProjectLifecycleActions project={project} />
    </div>
  );
}

/** Contrato principal do projeto, só para quem pode ver contratos. */
function useMainContract(projectId: number) {
  const { hasPermission } = usePermissions();
  const enabled = hasPermission("contracts:read");
  const contracts = useQuery({
    queryKey: ["contracts", projectId],
    queryFn: () => contractsApi.list(projectId),
    enabled,
  });
  return {
    enabled,
    contracts,
    contract: mainContract(contracts.data ?? []),
  };
}

/** Rótulo da origem comercial pelos parâmetros financeiros (se puder lê-los). */
function useOriginLabel(contract: Contract | null) {
  const { hasPermission } = usePermissions();
  const code = contract?.data.commercial_origin_code ?? null;
  const settings = useQuery({
    queryKey: ["finance-settings"],
    queryFn: financeSettingsApi.overview,
    enabled: Boolean(code) && hasPermission("finance-settings:read"),
  });
  if (!contract) return null;
  const origin = settings.data?.current?.values.commercial_origins.find(
    (item) => item.code === code,
  );
  return origin?.label ?? contract.data.commercial_origin ?? code;
}

function ProjectOverview({ project }: { project: Project }) {
  const { enabled, contracts, contract } = useMainContract(project.id);
  const origin = useOriginLabel(contract);
  const data = contract?.data;
  const open = project.status !== "finished" && project.status !== "cancelled";
  const value = data?.current_value ?? data?.original_value ?? null;
  const extra =
    data?.current_value && data.original_value
      ? Number(data.current_value) - Number(data.original_value)
      : 0;
  const perTag =
    value && data?.estimated_assets
      ? Number(value) / data.estimated_assets
      : null;
  const sector =
    data?.client_sector === "public"
      ? "Público"
      : data?.client_sector === "private"
        ? "Privado"
        : null;

  return (
    <section
      className="premium-panel p-5 sm:p-6"
      aria-labelledby="project-overview-heading"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="project-overview-heading" className="text-lg font-bold">
          Projeto
        </h2>
        <StatusBadge value={project.status} />
      </div>
      {enabled && contracts.isLoading ? (
        <LoadingState label="Carregando dados do contrato" />
      ) : null}
      {enabled && contracts.isError ? (
        <ErrorState
          message="Não foi possível carregar os dados do contrato."
          onRetry={() => void contracts.refetch()}
        />
      ) : null}
      <dl className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {open ? (
          <Item
            label="Motivo (se em aberto)"
            value={
              project.open_reason
                ? projectOpenReasonLabels[project.open_reason]
                : null
            }
          />
        ) : null}
        <Item label="Empresa" value={project.company_name} />
        {enabled ? (
          <>
            <Item label="Segmento" value={data?.segment} />
            <Item label="UF" value={data?.state} />
            <Item label="Ano" value={data?.year} />
            <Item
              label="Data do contrato"
              value={
                data?.contracted_on && formatProjectDate(data.contracted_on)
              }
            />
            <Item
              label="Valor do contrato"
              value={value && formatMoney(value)}
              hint={
                extra > 0
                  ? `Contrato ${formatMoney(data?.original_value)} + adicional ${formatMoney(extra)}`
                  : undefined
              }
            />
            <Item
              label="Qtde de itens no contrato"
              value={data?.estimated_assets?.toLocaleString("pt-BR")}
            />
          </>
        ) : null}
        {enabled ? (
          <>
            <Item
              label="Custo por placa"
              value={perTag != null ? formatMoney(perTag.toFixed(2)) : null}
            />
            <Item
              label="Despesas por conta de"
              value={
                data?.expenses_paid_by && payerLabel[data.expenses_paid_by]
              }
            />
            <Item
              label="Cliente recorrente"
              value={data ? (data.recurring ? "Sim" : "Não") : null}
            />
            <Item label="Tipo" value={sector} />
            <Item label="Origem" value={origin} />
            <Item label="Local da vistoria" value={data?.survey_location} />
          </>
        ) : null}
      </dl>
      {enabled ? (
        <div className="mt-5">
          <p className="text-xs font-semibold text-muted-foreground">
            Serviços e conformidade
          </p>
          <ul
            className="mt-2 flex flex-wrap gap-2"
            aria-label="Serviços e conformidade"
          >
            {projectServiceOptions.map((service) => {
              const on = Boolean(data?.services.includes(service));
              return (
                <li
                  key={service}
                  className={cn(
                    "rounded-md border px-2 py-1 text-xs font-semibold",
                    on
                      ? "border-success/30 bg-success-subtle text-success"
                      : "border-border/60 bg-muted/30 text-muted-foreground",
                  )}
                >
                  <span className="sr-only">
                    {on ? "Contratado: " : "Não contratado: "}
                  </span>
                  {service}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {enabled && !contracts.isLoading && !contracts.isError && !contract ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Projeto sem contrato cadastrado: os dados comerciais aparecem depois
          de preenchidos em "Editar projeto".
        </p>
      ) : null}
    </section>
  );
}

/**
 * Colunas calculadas da aba Projetos do Netlify, em dois blocos: execução
 * (campo e prazos) e custos e orçado. Valores de módulos que o usuário não
 * pode ver nem são enviados pela API e não aparecem aqui.
 */
function ProjectIndicators({ project }: { project: Project }) {
  const indicators = useProjectIndicators(project.id);
  const { enabled, contract } = useMainContract(project.id);
  const data = contract?.data;
  const item = indicators.data;
  const located = item?.inventory;
  const completion = located?.completion_pct ?? null;
  const technicians = item?.technicians;
  const budget = item?.budget;
  const budgetHint = budget?.settings_missing
    ? "Sem parâmetros financeiros vigentes."
    : undefined;
  const contractedOn = data?.contracted_on ?? null;
  const finishedOn = project.finished_at?.slice(0, 10) ?? null;
  const months = (from?: string | null) =>
    formatOneDecimal(monthsBetween(from, finishedOn));

  return (
    <>
      <section
        className="premium-panel p-5 sm:p-6"
        aria-labelledby="project-execution-heading"
      >
        <h2 id="project-execution-heading" className="text-lg font-bold">
          Execução
        </h2>
        {indicators.isError ? (
          <ErrorState
            message="Não foi possível carregar os indicadores do projeto."
            onRetry={() => void indicators.refetch()}
          />
        ) : null}
        <dl className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {item?.addresses ? (
            <Item label="Qtde de endereços" value={item.addresses.count} />
          ) : null}
          {located ? (
            <>
              <Item
                label="Qtde de itens localizados"
                value={located.located_items.toLocaleString("pt-BR")}
                hint="Itens do inventário, sem não encontrados, duplicados e fora da base."
              />
              <Item
                label="% concluído"
                value={completion && `${formatOneDecimal(completion)}%`}
                alert={Number(completion) > 100}
                hint={
                  Number(completion) > 100
                    ? "Itens localizados acima da quantidade do contrato."
                    : completion == null
                      ? "Depende da qtde de itens do contrato."
                      : "Itens localizados ÷ itens do contrato."
                }
              />
            </>
          ) : null}
          <Item
            label="Conclusão"
            value={finishedOn && formatProjectDate(finishedOn)}
          />
          <Item
            label="Início do inventário"
            value={project.start_date && formatProjectDate(project.start_date)}
          />
          <Item
            label="Fim do inventário"
            value={project.end_date && formatProjectDate(project.end_date)}
          />
          <Item
            label="Dias em campo"
            value={fieldDays(project.start_date, project.end_date)}
            hint="Fim − início do inventário + 1."
          />
          {enabled ? (
            <Item
              label="Tempo conclusão/contrato (meses)"
              value={months(contractedOn)}
              hint={finishedOn ? undefined : "Calculado ao concluir o projeto."}
            />
          ) : null}
          <Item
            label="Tempo conclusão/início do inventário (meses)"
            value={months(project.start_date)}
            hint={finishedOn ? undefined : "Calculado ao concluir o projeto."}
          />
        </dl>
      </section>
      {technicians || item?.expenses || located || budget || enabled ? (
        <section
          className="premium-panel p-5 sm:p-6"
          aria-labelledby="project-costs-heading"
        >
          <h2 id="project-costs-heading" className="text-lg font-bold">
            Custos e orçado
          </h2>
          <dl className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {technicians ? (
              <>
                <Item
                  label="Despesas com técnicos"
                  value={formatMoney(technicians.expenses)}
                  hint="Diárias lançadas, sem as canceladas."
                />
                <Item
                  label="% despesas com técnicos"
                  value={
                    technicians.pct && `${formatOneDecimal(technicians.pct)}%`
                  }
                  alert={technicians.pct_alert}
                  hint={
                    technicians.pct_alert && technicians.alert_pct
                      ? `Acima do limite de ${formatOneDecimal(technicians.alert_pct)}% dos parâmetros.`
                      : "Sobre o valor do contrato."
                  }
                />
              </>
            ) : null}
            {item?.expenses ? (
              <Item
                label="Despesas não reembolsáveis"
                value={formatMoney(item.expenses.non_reimbursable)}
                hint={
                  item.expenses.unclassified
                    ? `${item.expenses.unclassified} despesa(s) sem tipo não entram.`
                    : undefined
                }
              />
            ) : null}
            {located ? (
              <Item
                label="Valor justo"
                value={located.fair_value && formatMoney(located.fair_value)}
                hint={
                  located.valued_items
                    ? `Soma do valor usado de ${located.valued_items.toLocaleString("pt-BR")} item(ns) avaliado(s).`
                    : "Nenhum item avaliado."
                }
              />
            ) : null}
            {budget ? (
              <>
                <Item
                  label="Orçado inventariante"
                  value={budget.inventory && formatMoney(budget.inventory)}
                  hint={
                    budgetHint ??
                    (budget.items_per_day && budget.daily_rate
                      ? `Itens do contrato ÷ ${budget.items_per_day} por dia × ${formatMoney(budget.daily_rate)}.`
                      : undefined)
                  }
                />
                <Item
                  label="Orçado despesas"
                  value={budget.expenses && formatMoney(budget.expenses)}
                  hint={
                    budgetHint ??
                    (data?.expenses_paid_by === "company"
                      ? `${formatOneDecimal(budget.expenses_pct)}% do valor do contrato.`
                      : "Só quando as despesas são da empresa.")
                  }
                />
              </>
            ) : null}
            {enabled ? (
              <Item label="Qtde. meses orçado" value={data?.budgeted_months} />
            ) : null}
          </dl>
        </section>
      ) : null}
    </>
  );
}

/** Dados que só o GAI tem, recolhidos como em "Mais detalhes" do cadastro. */
function ProjectMoreDetails({ project }: { project: Project }) {
  const { enabled, contract } = useMainContract(project.id);
  const data = contract?.data;
  return (
    <details className="premium-panel p-5 sm:p-6">
      <summary className="cursor-pointer text-sm font-semibold">
        Mais detalhes
      </summary>
      <dl className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <Item label="Código" value={project.code} />
        <Item
          label="Tipo de projeto"
          value={
            project.project_type && projectTypeLabels[project.project_type]
          }
        />
        <Item
          label="Responsável pelo projeto"
          value={project.responsible_user_name}
        />
        <Item
          label="Responsável pelo planejamento"
          value={project.planning_responsible_user_name}
        />
        {enabled ? (
          <>
            <Item label="Número do contrato" value={data?.number} />
            <Item
              label="Início da vigência"
              value={data?.starts_on && formatProjectDate(data.starts_on)}
            />
            <Item
              label="Fim da vigência"
              value={
                (data?.current_ends_on ?? data?.ends_on) &&
                formatProjectDate(data?.current_ends_on ?? data?.ends_on)
              }
            />
          </>
        ) : null}
        <Item
          label="Responsável pelo lançamento"
          value={project.created_by_name}
        />
        <Item label="Criado em" value={formatDateTime(project.created_at)} />
        <Item
          label="Atualizado em"
          value={formatDateTime(project.updated_at)}
        />
        <Item label="Descrição" value={project.description} wide />
        <Item
          label="Observações de planejamento"
          value={project.planning_notes}
          wide
        />
      </dl>
    </details>
  );
}

/**
 * Módulos que não estão nas abas do projeto: só o atalho, sem indicadores,
 * com o mesmo alerta de aprovação pendente que a barra usava.
 */
function ProjectModules({ projectId }: { projectId: number }) {
  const { hasPermission } = usePermissions();
  const dashboard = useProjectDashboard(projectId);
  const alerts = dashboard.data
    ? projectTabAlerts(dashboard.data, {
        approvePayments: hasPermission("payments:approve"),
        approveExpenses: hasPermission("expenses:approve"),
        reschedulePayments: hasPermission("payments:reschedule"),
      })
    : {};
  const modules: Array<{
    title: string;
    to: string;
    permissions: string[];
    alert?: string;
  }> = [
    {
      title: "Contratos",
      to: `/app/projects/${projectId}/contracts`,
      permissions: ["contracts:read"],
    },
    {
      title: "Remuneração",
      to: `/app/projects/${projectId}/finance/remuneration`,
      permissions: ["payments:read"],
      alert: alerts.remuneration?.description,
    },
    {
      title: "Financeiro",
      to: `/app/projects/${projectId}/finance`,
      permissions: ["payments:read", "expenses:read"],
      alert: alerts.finance?.description,
    },
    {
      title: "Prestação de contas",
      to: `/app/projects/${projectId}/finance/accountabilities`,
      permissions: ["expense-accountabilities:read"],
    },
  ];
  const visible = modules.filter((module) =>
    module.permissions.every((key) => hasPermission(key)),
  );
  if (!visible.length) return null;
  return (
    <nav aria-label="Módulos do projeto" className="flex flex-wrap gap-2">
      {visible.map((module) => (
        <Link
          key={module.title}
          to={module.to}
          title={module.alert ? `Atenção: ${module.alert}` : undefined}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-card/80 px-3 text-sm font-semibold text-foreground transition hover:border-primary/25 hover:bg-primary-subtle hover:text-primary"
        >
          {module.alert ? (
            <AlertTriangle
              size={14}
              className="text-destructive"
              aria-label={`Atenção: ${module.alert}`}
            />
          ) : null}
          {module.title}
        </Link>
      ))}
    </nav>
  );
}

function Item({
  label,
  value,
  hint,
  wide,
  alert,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  wide?: boolean;
  /** Valor fora do esperado (limite dos parâmetros ou acima do contrato). */
  alert?: boolean;
}) {
  const empty = value == null || value === "" || value === false;
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-[0.625rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1 whitespace-pre-wrap break-words text-sm font-semibold",
          alert && !empty ? "text-destructive" : "text-foreground",
        )}
        title={hint}
      >
        {empty ? "—" : value}
      </dd>
      {hint ? (
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function ProjectError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  // Decide pelo status/código da API, não pelo texto (que é traduzido).
  if (
    error instanceof ApiError &&
    (error.status === 404 || error.code === "NOT_FOUND")
  ) {
    return (
      <EmptyState
        title="Projeto não encontrado"
        description="Este projeto não existe ou foi removido."
      />
    );
  }
  const message =
    error instanceof Error
      ? error.message
      : "Não foi possível carregar o projeto.";
  return <ErrorState message={message} onRetry={onRetry} />;
}
