import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataPanel, DataPanelFilters } from "@/components/base/DataPanel";
import { DataTable } from "@/components/base/DataTable";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { Pagination } from "@/components/base/Pagination";
import { EmptyState, ErrorState, LoadingState } from "@/components/base/States";
import { rememberProject } from "@/features/projects/projectArea";
import { projectServiceOptions } from "@/features/projects/projectContractDraft";
import { cn } from "@/utils/cn";
import {
  useInventoryOverview,
  type InventoryOverviewItem,
  type InventoryOverviewSituation,
} from "./inventoryOverview";

/** Cores da lista do sistema anterior: verde, amarelo, branco com borda laranja e cinza. */
const situation: Record<
  InventoryOverviewSituation,
  { label: string; badge: string; row: string }
> = {
  in_progress: {
    label: "● Inventário em andamento",
    badge: "bg-emerald-700 text-white dark:bg-emerald-600",
    row: "bg-emerald-50 dark:bg-emerald-950/40 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-emerald-700",
  },
  start_field: {
    label: "⚠ Iniciar campo",
    badge: "bg-amber-400 text-amber-950",
    row: "bg-amber-50 dark:bg-amber-950/40 [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-amber-500",
  },
  open: {
    label: "Em aberto",
    badge:
      "bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-100",
    row: "[&>td:first-child]:border-l-4 [&>td:first-child]:border-l-orange-400",
  },
  finished: {
    label: "Concluído",
    badge: "bg-slate-500 text-white",
    row: "bg-muted/60 text-muted-foreground [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-slate-400",
  },
  cancelled: {
    label: "Cancelado",
    badge: "bg-slate-500 text-white",
    row: "bg-muted/60 text-muted-foreground [&>td:first-child]:border-l-4 [&>td:first-child]:border-l-slate-400",
  },
};

const numberFormat = new Intl.NumberFormat("pt-BR");

/** % encontrado com as cores do sistema anterior: acima de 100% vermelho, 100% verde, 50% ou mais âmbar. */
function FoundPct({ value }: { value: string | null }) {
  if (value == null) return <>—</>;
  const pct = Number(value);
  return (
    <span
      className={cn(
        "font-semibold",
        pct > 100
          ? "text-destructive"
          : pct >= 100
            ? "text-emerald-700 dark:text-emerald-400"
            : pct >= 50
              ? "text-amber-700 dark:text-amber-400"
              : undefined,
      )}
      title={
        pct > 100
          ? "Itens inventariados acima da quantidade do contrato"
          : undefined
      }
    >
      {pct.toLocaleString("pt-BR", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}
      %
    </span>
  );
}

function Scope({ services }: { services: string[] | null }) {
  if (!services) return <>—</>;
  return (
    <ul className="flex min-w-[21rem] flex-wrap gap-1" aria-label="Escopo">
      {projectServiceOptions.map((service) => {
        const on = services.includes(service);
        return (
          <li
            key={service}
            className={cn(
              "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
              on
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground",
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
  );
}

/**
 * Entrada da aba Inventário, como a lista "Projetos" do sistema anterior: todos os
 * projetos com itens do contrato, itens inventariados, % encontrado e escopo, coloridos
 * pela situação (calculada, sem marcação manual). Clicar abre o inventário do projeto.
 */
export function InventoryOverviewPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState(false);
  const list = useInventoryOverview({
    search: search.trim() || undefined,
    open_only: openOnly || undefined,
    page,
    page_size: 20,
  });
  const data = list.data;
  function open(item: InventoryOverviewItem) {
    rememberProject(item.project_id);
    navigate(`/app/projects/${item.project_id}/inventory-items`);
  }
  return (
    <PageContainer>
      <PageHeader
        title="Inventário"
        description="Projetos e o andamento do inventário de cada um. Clique no projeto para abrir o inventário."
      />
      <DataPanel
        title="Projetos"
        titleId="inventory-overview-title"
        count={
          data
            ? `${numberFormat.format(data.total)} projeto(s) · ${numberFormat.format(data.open)} em aberto`
            : undefined
        }
        hidden={hidden}
        onToggle={() => setHidden((value) => !value)}
        contentId="inventory-overview-content"
      >
        <>
          <DataPanelFilters label="Filtros dos projetos do inventário">
            <input
              type="search"
              aria-label="Buscar projeto, segmento, UF ou ano"
              placeholder="Buscar projeto, segmento, UF…"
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
                checked={openOnly}
                onChange={(event) => {
                  setOpenOnly(event.target.checked);
                  setPage(1);
                }}
              />
              Somente em aberto
            </label>
          </DataPanelFilters>
          {list.isLoading ? (
            <LoadingState label="Carregando projetos do inventário" />
          ) : list.isError ? (
            <ErrorState
              message={(list.error as Error).message}
              onRetry={() => void list.refetch()}
            />
          ) : !data?.items.length ? (
            search.trim() || openOnly ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">
                Nenhum projeto encontrado.
              </p>
            ) : (
              <EmptyState
                title="Nenhum projeto cadastrado"
                description="Os projetos do Painel Geral aparecem aqui."
              />
            )
          ) : (
            <>
              <DataTable
                bare
                caption="Projetos do inventário"
                items={data.items}
                getKey={(item) => item.project_id}
                rowClassName={(item) => situation[item.situation].row}
                columns={[
                  {
                    header: "Projetos",
                    cell: (item) => (
                      <button
                        type="button"
                        onClick={() => open(item)}
                        className="min-w-[12rem] text-left font-semibold text-primary hover:underline"
                      >
                        {item.project_name}
                      </button>
                    ),
                  },
                  {
                    header: "Qtde Itens Contrato",
                    numeric: true,
                    cell: (item) =>
                      item.contract_items == null
                        ? "—"
                        : numberFormat.format(item.contract_items),
                  },
                  {
                    header: "Qtde Itens Inventariados",
                    numeric: true,
                    cell: (item) =>
                      item.inventoried_items ? (
                        numberFormat.format(item.inventoried_items)
                      ) : (
                        <span className="text-muted-foreground">
                          Nenhum item
                        </span>
                      ),
                  },
                  {
                    header: "% Encontrado",
                    numeric: true,
                    cell: (item) => <FoundPct value={item.found_pct} />,
                  },
                  {
                    header: "Situação",
                    cell: (item) => (
                      <span
                        className={cn(
                          "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold",
                          situation[item.situation].badge,
                        )}
                      >
                        {situation[item.situation].label}
                      </span>
                    ),
                  },
                  {
                    header: "Escopo",
                    cell: (item) => <Scope services={item.services} />,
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
