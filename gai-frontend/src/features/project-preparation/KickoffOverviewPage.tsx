import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataPanel, DataPanelFilters } from "@/components/base/DataPanel";
import { DataTable } from "@/components/base/DataTable";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { Pagination } from "@/components/base/Pagination";
import { EmptyState, ErrorState, LoadingState } from "@/components/base/States";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthContext";
import { usePermissions } from "@/features/auth/usePermissions";
import { rememberProject } from "@/features/projects/projectArea";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";
import {
  PreparationActionDialog,
  type PreparationAction,
} from "./PreparationActionDialog";
import { usePreparationOverview } from "./preparationQueries";
import { TemplateManager } from "./TemplateManager";
import type { PreparationOverviewItem } from "./preparationTypes";

type SituationFilter = "" | "open" | "approved";

const situation: Record<
  PreparationOverviewItem["status"],
  { label: string; tone: string }
> = {
  draft: {
    label: "Em andamento",
    tone: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  },
  in_progress: {
    label: "Em andamento",
    tone: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  },
  approved: {
    label: "Concluída",
    tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100",
  },
  archived: { label: "Arquivada", tone: "bg-muted text-muted-foreground" },
};

/** Tela do kick-off dentro do projeto, já com este kick-off aberto. */
function kickoffHref(
  item: Pick<PreparationOverviewItem, "id" | "project_id">,
) {
  return `/app/projects/${item.project_id}/preparation/kickoff?id=${item.id}`;
}

/**
 * Entrada da aba Kick-off, como no sistema anterior: a lista de todos os kick-offs da
 * organização (em andamento primeiro), com busca por cliente ou projeto, situação,
 * progresso dos itens realizados e Concluir/Reabrir na linha. Clicar abre o kick-off no
 * projeto. O ⚠ do menu traz para cá com "Em andamento" já filtrado (?situacao=open).
 */
export function KickoffOverviewPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const permissions = usePermissions();
  const organizationId = useAuth().user?.organization_id ?? null;
  const [modelsOpen, setModelsOpen] = useState(false);
  const status = (
    ["open", "approved"].includes(params.get("situacao") ?? "")
      ? params.get("situacao")
      : ""
  ) as SituationFilter;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState(false);
  const [message, setMessage] = useState("");
  const [rowAction, setRowAction] = useState<{
    item: PreparationOverviewItem;
    action: PreparationAction;
  }>();
  const list = usePreparationOverview({
    kind: "kickoff",
    search: search.trim() || undefined,
    status: status || undefined,
    page,
    page_size: 20,
  });
  const canApprove = permissions.hasPermission("project-preparation:approve");
  const data = list.data;
  function open(item: PreparationOverviewItem) {
    rememberProject(item.project_id);
    navigate(kickoffHref(item));
  }
  return (
    <PageContainer>
      <PageHeader
        title="Kick-off"
        description="Kick-offs de todos os projetos. Clique no cliente para abrir o kick-off."
        action={
          organizationId ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setModelsOpen(true)}
            >
              Modelos da organização
            </Button>
          ) : undefined
        }
      />
      {message ? (
        <p
          role="status"
          className="rounded-lg border border-primary/20 bg-primary-subtle p-3 text-sm text-primary"
        >
          {message}
        </p>
      ) : null}
      <DataPanel
        title="Kick-offs"
        titleId="kickoff-overview-title"
        count={data ? `${data.total}` : undefined}
        hidden={hidden}
        onToggle={() => setHidden((value) => !value)}
        contentId="kickoff-overview-content"
      >
        <>
          <DataPanelFilters label="Filtros dos kick-offs">
            <input
              type="search"
              aria-label="Buscar cliente ou projeto"
              placeholder="Buscar cliente ou projeto…"
              className="min-h-8 rounded-[6px] border border-input bg-background px-3 text-sm md:w-72"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
            <select
              aria-label="Situação"
              className="min-h-8 rounded-[6px] border border-input bg-background px-2 text-sm"
              value={status}
              onChange={(event) => {
                const next = new URLSearchParams(params);
                if (event.target.value)
                  next.set("situacao", event.target.value);
                else next.delete("situacao");
                setParams(next, { replace: true });
                setPage(1);
              }}
            >
              <option value="">Todas as situações</option>
              <option value="open">Em andamento</option>
              <option value="approved">Concluída</option>
            </select>
          </DataPanelFilters>
          {list.isLoading ? (
            <LoadingState label="Carregando kick-offs" />
          ) : list.isError ? (
            <ErrorState
              message={(list.error as Error).message}
              onRetry={() => void list.refetch()}
            />
          ) : !data?.items.length ? (
            search.trim() || status ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">
                Nenhum kick-off encontrado.
              </p>
            ) : (
              <EmptyState
                title="Nenhum kick-off criado"
                description="O kick-off é criado ao ativar o projeto."
              />
            )
          ) : (
            <>
              <DataTable
                bare
                caption="Kick-offs"
                items={data.items}
                getKey={(item) => item.id}
                rowClassName={(item) =>
                  item.status === "approved"
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30"
                    : undefined
                }
                columns={[
                  {
                    header: "Cliente",
                    cell: (item) => (
                      <button
                        type="button"
                        onClick={() => open(item)}
                        className="text-left font-semibold text-primary hover:underline"
                      >
                        {item.title}
                      </button>
                    ),
                  },
                  { header: "Projeto", cell: (item) => item.project_name },
                  {
                    header: "Data",
                    cell: (item) =>
                      formatDate(item.scheduled_date ?? item.created_at),
                  },
                  {
                    header: "Check list",
                    numeric: true,
                    cell: (item) =>
                      `${item.progress.realized} de ${item.progress.total} (${Math.round(item.progress.realized_percent ?? 0)}%)`,
                  },
                  {
                    header: "Situação",
                    cell: (item) => (
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                          situation[item.status].tone,
                        )}
                      >
                        {situation[item.status].label}
                      </span>
                    ),
                  },
                  {
                    header: "Ações",
                    cell: (item) =>
                      !canApprove ||
                      !item.project_operational ? null : item.status ===
                        "approved" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          aria-label={`Reabrir ${item.title}`}
                          onClick={() =>
                            setRowAction({ item, action: "reopen" })
                          }
                        >
                          Reabrir
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          title="Marcar como concluído"
                          aria-label={`Concluir ${item.title}`}
                          onClick={() =>
                            setRowAction({ item, action: "approve" })
                          }
                          className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          ✓ Concluir
                        </Button>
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
      {rowAction ? (
        <PreparationActionDialog
          key={`${rowAction.item.id}-${rowAction.action}`}
          projectId={rowAction.item.project_id}
          instance={rowAction.item}
          action={rowAction.action}
          onClose={() => setRowAction(undefined)}
          onDone={(text) => {
            setRowAction(undefined);
            setMessage(text);
          }}
        />
      ) : null}
      {modelsOpen && organizationId ? (
        <TemplateManager
          organizationId={organizationId}
          kind="kickoff"
          canEdit={permissions.hasPermission("project-preparation:edit")}
          onClose={() => setModelsOpen(false)}
        />
      ) : null}
    </PageContainer>
  );
}
