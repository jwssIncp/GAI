import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Kpi, KpiGrid } from "@/components/base/Cards";
import { DataPanel, DataPanelFilters } from "@/components/base/DataPanel";
import { DataTable } from "@/components/base/DataTable";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { Pagination } from "@/components/base/Pagination";
import { EmptyState, ErrorState, LoadingState } from "@/components/base/States";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/usePermissions";
import { rememberProject } from "@/features/projects/projectArea";
import { canMutateProjectOperations } from "@/features/projects/projectLifecycle";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";
import {
  fieldOverviewApi,
  fieldOverviewKeys,
  nextHighlight,
  useFieldOverview,
  type FieldHighlightColor,
  type FieldOverviewItem,
} from "./fieldOverview";

const highlightRow: Record<FieldHighlightColor, string> = {
  yellow: "bg-amber-100/80 dark:bg-amber-900/40",
  purple: "bg-violet-100/80 dark:bg-violet-900/40",
};
const highlightLabel: Record<FieldHighlightColor, string> = {
  yellow: "Amarelo",
  purple: "Roxo",
};

function Situation({ item }: { item: FieldOverviewItem }) {
  const tone = !item.checklist
    ? "bg-muted text-muted-foreground"
    : item.checklist.status === "completed"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"
      : "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100";
  const label = !item.checklist
    ? "Sem check list"
    : item.checklist.status === "completed"
      ? "Concluído"
      : "Em aberto";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
        tone,
      )}
    >
      {label}
    </span>
  );
}

/**
 * Entrada da aba Pendências - Campo, como no sistema anterior: os projetos em operação com a
 * situação do check list de campo (100% quando as obrigatórias estão feitas), indicadores,
 * busca e "Somente com pendência". O destaque amarelo/roxo é da equipe toda e sobe a linha.
 * Ao abrir, quem pode editar cria o check list que faltar (idempotente no servidor).
 */
export function FieldOverviewPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const permissions = usePermissions();
  const canEdit = permissions.hasPermission("field-coordination:edit");
  const [search, setSearch] = useState("");
  const [pendingOnly, setPendingOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState("");
  const list = useFieldOverview({
    search: search.trim() || undefined,
    pending_only: pendingOnly,
    page,
    page_size: 20,
  });
  const ensure = useMutation({
    mutationFn: fieldOverviewApi.ensure,
    onSuccess: (result) => {
      if (result.created)
        void client.invalidateQueries({ queryKey: fieldOverviewKeys.all });
    },
  });
  const ensured = useRef(false);
  useEffect(() => {
    if (!canEdit || ensured.current) return;
    ensured.current = true;
    ensure.mutate();
  }, [canEdit, ensure]);
  const highlight = useMutation({
    mutationFn: (item: FieldOverviewItem) =>
      fieldOverviewApi.setHighlight(
        item.project_id,
        nextHighlight(item.highlight.color),
        item.highlight.revision,
      ),
    onMutate: () => setError(""),
    onError: (failure: Error) => setError(failure.message),
    onSettled: () =>
      client.invalidateQueries({ queryKey: fieldOverviewKeys.all }),
  });
  const data = list.data;
  function open(item: FieldOverviewItem) {
    rememberProject(item.project_id);
    navigate(`/app/projects/${item.project_id}/field-coordination`);
  }
  return (
    <PageContainer>
      <PageHeader
        title="Pendências - Campo"
        description="Projetos em operação e o check list de campo de cada um. Clique no projeto para abrir o check list."
        action={
          <Link
            to="/app/projects/field/projetos?escolher=1"
            className="inline-flex min-h-9 items-center rounded-[7px] border border-input px-3 text-sm font-semibold text-primary hover:bg-primary-subtle"
          >
            Abrir por projeto
          </Link>
        }
      />
      {data ? (
        <KpiGrid label="Indicadores de campo">
          <Kpi
            label="Projetos em aberto"
            value={data.kpis.open_projects}
            hint="em operação (rascunho, ativo ou pausado)"
            tone="warning"
          />
          <Kpi
            label="Check lists em andamento"
            value={data.kpis.in_progress}
            hint="ainda não estão 100%"
            tone="danger"
          />
          <Kpi
            label="Check lists 100%"
            value={data.kpis.completed}
            hint="sem pendência de campo"
          />
        </KpiGrid>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DataPanel
        title="Pendências - Campo"
        titleId="field-overview-title"
        count={data ? `${data.total} projeto(s)` : undefined}
        hidden={hidden}
        onToggle={() => setHidden((value) => !value)}
        contentId="field-overview-content"
      >
        <>
          <DataPanelFilters label="Filtros das pendências de campo">
            <input
              type="search"
              aria-label="Buscar projeto, empresa ou UF"
              placeholder="Buscar projeto, empresa, UF…"
              className="min-h-8 rounded-[6px] border border-input bg-background px-3 text-sm md:w-72"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={pendingOnly}
                onChange={(event) => {
                  setPendingOnly(event.target.checked);
                  setPage(1);
                }}
              />
              Somente com pendência
            </label>
          </DataPanelFilters>
          {list.isLoading ? (
            <LoadingState label="Carregando pendências de campo" />
          ) : list.isError ? (
            <ErrorState
              message={(list.error as Error).message}
              onRetry={() => void list.refetch()}
            />
          ) : !data?.items.length ? (
            search.trim() || pendingOnly ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">
                Nenhum projeto encontrado.
              </p>
            ) : (
              <EmptyState
                title="Nenhum projeto em operação"
                description="Os projetos em rascunho, ativos ou pausados aparecem aqui."
              />
            )
          ) : (
            <>
              <DataTable
                bare
                caption="Pendências - Campo"
                items={data.items}
                getKey={(item) => item.project_id}
                rowClassName={(item) =>
                  item.highlight.color
                    ? highlightRow[item.highlight.color]
                    : item.checklist?.status === "completed"
                      ? "bg-emerald-50/70 dark:bg-emerald-950/30"
                      : undefined
                }
                columns={[
                  {
                    header: "Projeto",
                    cell: (item) => (
                      <button
                        type="button"
                        onClick={() => open(item)}
                        className="text-left font-semibold text-primary hover:underline"
                      >
                        {item.project_name}
                      </button>
                    ),
                  },
                  { header: "Empresa", cell: (item) => item.company_name ?? "—" },
                  { header: "UF", cell: (item) => item.state ?? "—" },
                  {
                    header: "Ano",
                    numeric: true,
                    cell: (item) => item.year ?? "—",
                  },
                  {
                    header: "Status",
                    cell: (item) => <Situation item={item} />,
                  },
                  {
                    header: "Check list",
                    numeric: true,
                    cell: (item) =>
                      item.checklist
                        ? `${item.checklist.done} de ${item.checklist.total}`
                        : "—",
                  },
                  {
                    header: "Conclusão",
                    cell: (item) =>
                      item.checklist?.status === "completed" ? (
                        <span className="inline-flex flex-wrap items-center gap-2 text-sm">
                          <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100">
                            Check list 100%
                          </span>
                          {item.checklist.completed_at ? (
                            <span className="text-muted-foreground">
                              {formatDate(item.checklist.completed_at)}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        "—"
                      ),
                  },
                  {
                    header: "Destaque",
                    cell: (item) =>
                      canEdit &&
                      canMutateProjectOperations(item.project_status) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={highlight.isPending}
                          aria-label={`Destaque de ${item.project_name}: ${item.highlight.color ? highlightLabel[item.highlight.color] : "nenhum"}. Trocar`}
                          title="Trocar o destaque (normal → amarelo → roxo → normal)"
                          onClick={() => highlight.mutate(item)}
                        >
                          {item.highlight.color
                            ? highlightLabel[item.highlight.color]
                            : "Destacar"}
                        </Button>
                      ) : item.highlight.color ? (
                        highlightLabel[item.highlight.color]
                      ) : (
                        "—"
                      ),
                  },
                ]}
              />
              <div className="px-5 py-3">
                <Pagination
                  page={data.page}
                  totalPages={data.total_pages}
                  onPageChange={setPage}
                />
              </div>
            </>
          )}
        </>
      </DataPanel>
    </PageContainer>
  );
}
