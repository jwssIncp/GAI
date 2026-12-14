import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { normalizePage } from "@/api/pagination";
import { DataPanel } from "@/components/base/DataPanel";
import { DataTable } from "@/components/base/DataTable";
import { FilterPanel } from "@/components/base/FilterPanel";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { Pagination } from "@/components/base/Pagination";
import { SearchInput } from "@/components/base/SearchInput";
import { ErrorState, LoadingState } from "@/components/base/States";
import { StatusBadge } from "@/components/base/StatusBadge";
import { Button } from "@/components/ui/button";
import { DrawerForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast-context";
import { useAuth } from "@/features/auth/AuthContext";
import { PermissionGate } from "@/features/auth/PermissionGate";
import { usePermissions } from "@/features/auth/usePermissions";
import { formatDate, formatInteger } from "@/utils/format";
import { contractDate, contractMoney } from "@/features/contracts/contractsApi";
import type {
  Project,
  ProjectStatus,
  ProjectType,
  UpdateProjectRequest,
} from "@/types/api";
import { ProjectForm } from "./ProjectForm";
import { useProjectCreation } from "./useProjectCreation";
import { ProjectLifecycleActions } from "./ProjectLifecycleActions";
import { ProjectsDashboard, ProjectsKpis } from "./ProjectsDashboard";
import { ProjectRegistrationSelect } from "./ProjectRegistrationSelect";
import { OrganizationSelect } from "./ProjectSelectors";
import { canMutateProjectOperations } from "./projectLifecycle";
import { useProject, useProjects, useUpdateProject } from "./projectQueries";
import { projectStatuses } from "./projectSchemas";
import {
  formatProjectDate,
  projectTypeLabels,
  projectSelectClass,
} from "./projectFields";
import { navigationHref } from "./navigationContext";

export function ProjectsPage() {
  const { user } = useAuth();
  const { isPlatformAdmin, hasPermission } = usePermissions();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = positiveInt(searchParams.get("page")) ?? 1;
  const search = searchParams.get("search") ?? "";
  const status = projectStatuses.includes(
    searchParams.get("status") as ProjectStatus,
  )
    ? (searchParams.get("status") as ProjectStatus)
    : undefined;
  const organizationId = isPlatformAdmin
    ? positiveInt(searchParams.get("organization_id"))
    : (user?.organization_id ?? undefined);
  const companyId = positiveInt(searchParams.get("company_id"));
  const typeValue = searchParams.get("project_type");
  const projectType =
    typeValue && Object.hasOwn(projectTypeLabels, typeValue)
      ? (typeValue as ProjectType)
      : undefined;
  const sortBy = [
    "name",
    "code",
    "start_date",
    "end_date",
    "created_at",
  ].includes(searchParams.get("sort_by") ?? "")
    ? (searchParams.get("sort_by") as
        | "name"
        | "code"
        | "start_date"
        | "end_date"
        | "created_at")
    : "created_at";
  const sortOrder =
    searchParams.get("sort_order") === "ASC"
      ? ("ASC" as const)
      : ("DESC" as const);
  const projects = useProjects({
    page,
    page_size: 20,
    search: search || undefined,
    status,
    organization_id: organizationId,
    company_id: companyId,
    project_type: projectType,
    sort_by: sortBy,
    sort_order: sortOrder,
  });
  // Mesmo recorte da lista para os KPIs e o Dashboard (filtros aceitos pela visão geral).
  const overviewFilters = Object.fromEntries(
    Object.entries({
      search: search || undefined,
      status,
      company_id: companyId ? String(companyId) : undefined,
    }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const editId = positiveInt(searchParams.get("edit"));
  const editing = useProject(editId);
  const updateProject = useUpdateProject(editId ?? 0);
  const pageData = projects.data ? normalizePage<Project>(projects.data) : null;

  function updateParams(
    values: Record<string, string | number | undefined>,
    replace = true,
  ) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    setSearchParams(next, { replace });
  }
  function closeEditor() {
    const back = searchParams.get("return_to");
    if (back && /^\/app\/projects\/\d+\/summary(?:\?|#|$)/.test(back))
      navigate(back);
    else
      updateParams({ new: undefined, edit: undefined, return_to: undefined });
  }
  async function update(payload: UpdateProjectRequest) {
    await updateProject.mutateAsync(payload);
    toast({
      title: "Projeto atualizado",
      description: "As alterações foram salvas.",
      tone: "success",
    });
  }

  const creating = searchParams.get("new") === "1";
  const editorOpen = creating || Boolean(editId);
  const editor = (
    <DrawerForm
      open={editorOpen}
      onOpenChange={(open) => {
        if (!open) closeEditor();
      }}
      title={creating ? "Novo projeto" : "Editar projeto"}
    >
      {creating ? (
        <PermissionGate permissions={["projects:create"]}>
          <ProjectCreateDrawerForm onDone={closeEditor} />
        </PermissionGate>
      ) : null}
      {!creating && editId ? (
        <PermissionGate permissions={["projects:update"]}>
          {editing.isLoading ? (
            <LoadingState label="Carregando projeto" />
          ) : null}
          {editing.isError ? (
            <ErrorState
              message={
                editing.error instanceof Error
                  ? editing.error.message
                  : undefined
              }
              onRetry={() => void editing.refetch()}
            />
          ) : null}
          {editing.data && canMutateProjectOperations(editing.data.status) ? (
            <ProjectForm
              key={editId}
              mode="edit"
              initial={editing.data}
              busy={updateProject.isPending}
              onSubmit={(payload) => update(payload as UpdateProjectRequest)}
              onCancel={closeEditor}
              onComplete={closeEditor}
            />
          ) : null}
          {editing.data && !canMutateProjectOperations(editing.data.status) ? (
            <div className="grid gap-4">
              <p>
                O status atual mantém o projeto somente para consulta. Os dados
                principais não podem ser editados.
              </p>
              <Button type="button" variant="secondary" onClick={closeEditor}>
                Voltar
              </Button>
            </div>
          ) : null}
        </PermissionGate>
      ) : null}
    </DrawerForm>
  );

  const columns = [
    {
      header: "Projeto",
      cell: (item: Project) => (
        <div className="grid gap-1">
          <Link
            className="font-semibold text-primary hover:underline"
            to={navigationHref(
              `/app/projects/${item.id}/summary`,
              searchParams,
            )}
          >
            {item.name}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">
            {item.code || `#${item.id}`}
          </span>
        </div>
      ),
    },
    {
      header: "Empresa",
      cell: (item: Project) => item.company_name || "Empresa não disponível",
    },
    {
      header: "Tipo",
      cell: (item: Project) =>
        item.project_type
          ? projectTypeLabels[item.project_type]
          : "Não definido",
    },
    {
      header: "Status",
      cell: (item: Project) => <StatusBadge value={item.status} />,
    },
    ...(pageData?.items.some((item) => item.contract !== undefined)
      ? contractColumns
      : []),
    {
      header: "Responsável",
      cell: (item: Project) => item.responsible_user_name || "Não definido",
    },
    {
      header: "Período previsto",
      cell: (item: Project) =>
        `${formatProjectDate(item.start_date)} – ${formatProjectDate(item.end_date)}`,
    },
    {
      header: "Criado em",
      cell: (item: Project) => formatDate(item.created_at),
    },
    ...(isPlatformAdmin
      ? [
          {
            header: "Organização",
            cell: (item: Project) => `Organização #${item.organization_id}`,
          },
        ]
      : []),
    {
      header: "Ações",
      cell: (item: Project) => (
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission("projects:update") &&
          canMutateProjectOperations(item.status) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                updateParams({ edit: item.id, new: undefined }, false)
              }
            >
              Editar
            </Button>
          ) : null}
          <ProjectLifecycleActions project={item} compact />
        </div>
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Painel Geral"
        description="Planejamento e acompanhamento dos projetos por empresa e operação."
        action={
          hasPermission("projects:create") ? (
            <Button
              type="button"
              onClick={() =>
                updateParams({ new: 1, edit: undefined }, false)
              }
            >
              Novo projeto
            </Button>
          ) : null
        }
      />
      <ProjectsKpis
        filters={overviewFilters}
        total={projects.data?.total_items}
        open={
          projects.data
            ? (projects.data.status_counts?.active ?? 0)
            : undefined
        }
      />
      <ProjectsDashboard
        filters={overviewFilters}
        status={status}
        onStatus={(value) => updateParams({ status: value, page: 1 })}
      />
      <FilterPanel>
        <div className="grid w-full min-w-0 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          <SearchInput
            value={search}
            onChange={(value) => updateParams({ search: value, page: 1 })}
            placeholder="Buscar nome, código ou descrição"
          />
          <select
            className={projectSelectClass}
            aria-label="Filtrar projeto por status"
            value={status ?? ""}
            onChange={(event) =>
              updateParams({ status: event.target.value, page: 1 })
            }
          >
            <option value="">Todos os status</option>
            {projectStatuses.map((value) => (
              <option key={value} value={value}>
                {statusLabel(value)}
              </option>
            ))}
          </select>
          {isPlatformAdmin ? (
            <OrganizationSelect
              value={organizationId ? String(organizationId) : ""}
              onChange={(value) =>
                updateParams({
                  organization_id: value,
                  company_id: undefined,
                  page: 1,
                })
              }
            />
          ) : null}
          {!isPlatformAdmin || organizationId ? (
            <ProjectRegistrationSelect
              key={`company-${organizationId ?? "session"}`}
              resource="companies"
              purpose="filter"
              label="Empresa"
              organizationId={isPlatformAdmin ? organizationId : undefined}
              value={companyId ? String(companyId) : ""}
              onChange={(value) => updateParams({ company_id: value, page: 1 })}
            />
          ) : null}
          <select
            aria-label="Filtrar por tipo"
            className={projectSelectClass}
            value={projectType ?? ""}
            onChange={(event) =>
              updateParams({ project_type: event.target.value, page: 1 })
            }
          >
            <option value="">Todos os tipos</option>
            {Object.entries(projectTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Ordenar projetos por"
            className={projectSelectClass}
            value={sortBy}
            onChange={(event) =>
              updateParams({ sort_by: event.target.value, page: 1 })
            }
          >
            {Object.entries({
              created_at: "Data de criação",
              name: "Nome",
              code: "Código",
              start_date: "Início previsto",
              end_date: "Término previsto",
            }).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Direção da ordenação"
            className={projectSelectClass}
            value={sortOrder}
            onChange={(event) =>
              updateParams({ sort_order: event.target.value, page: 1 })
            }
          >
            <option value="DESC">Decrescente</option>
            <option value="ASC">Crescente</option>
          </select>
        </div>
      </FilterPanel>
      {projects.isLoading ? <LoadingState label="Carregando projetos" /> : null}
      {projects.isError ? (
        <ErrorState
          message={
            projects.error instanceof Error ? projects.error.message : undefined
          }
          onRetry={() => void projects.refetch()}
        />
      ) : null}
      {!projects.isLoading && !projects.isError && pageData ? (
        <ProjectsListPanel total={projects.data?.total_items ?? pageData.items.length}>
          <DataTable
            bare
            caption="Projetos"
            columns={columns}
            items={pageData.items}
            getKey={(item) => item.id}
          />
          <div className="px-5 py-3">
            <Pagination
              page={pageData.page}
              totalPages={pageData.totalPages}
              onPageChange={(value) => updateParams({ page: value })}
            />
          </div>
        </ProjectsListPanel>
      ) : null}
      {editor}
    </PageContainer>
  );
}
function positiveInt(value: string | null) {
  const parsed = Number(value);
  return value && Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
}
function statusLabel(status: ProjectStatus) {
  return {
    draft: "Rascunho",
    active: "Ativo",
    paused: "Pausado",
    inactive: "Inativo",
    finished: "Finalizado",
    cancelled: "Cancelado",
    archived: "Arquivado",
  }[status];
}

/** Lista de projetos no painel com a faixa azul (padrão do sistema anterior), recolhível. */
function ProjectsListPanel({ total, children }: { total: number; children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  return (
    <DataPanel
      title="Lista de projetos"
      titleId="projects-list-title"
      contentId="projects-list"
      count={`${total} projeto${total === 1 ? "" : "s"}`}
      hidden={hidden}
      onToggle={() => setHidden(!hidden)}
    >
      {children}
    </DataPanel>
  );
}

const noContract = (
  <span className="text-xs text-muted-foreground">Sem contrato</span>
);
/** Colunas do contrato na lista (valor vigente, itens, segmento e data), como no sistema anterior. */
const contractColumns = [
  {
    header: "Valor",
    className: "text-right",
    cell: (item: Project) =>
      !item.contract ? (
        noContract
      ) : item.contract.current_value == null ? (
        <span className="text-xs text-muted-foreground">
          {item.contract.currency ? "Não informado" : "Moedas diferentes"}
        </span>
      ) : (
        <span className="tabular-nums">
          {contractMoney(item.contract.current_value, item.contract.currency!)}
          {item.contract.missing_value ? (
            <span className="block text-xs text-muted-foreground">
              {item.contract.missing_value} contrato(s) sem valor
            </span>
          ) : null}
        </span>
      ),
  },
  {
    header: "Itens",
    className: "text-right",
    cell: (item: Project) =>
      !item.contract
        ? "—"
        : item.contract.estimated_assets == null
          ? "—"
          : formatInteger(item.contract.estimated_assets),
  },
  {
    header: "Segmento",
    cell: (item: Project) =>
      !item.contract
        ? "—"
        : item.contract.segments.join(", ") || "—",
  },
  {
    header: "Data do contrato",
    cell: (item: Project) =>
      !item.contract ? "—" : contractDate(item.contract.contracted_on),
  },
];

/** Criação na janela lateral da lista: ao salvar, fecha e o projeto aparece na lista. */
function ProjectCreateDrawerForm({ onDone }: { onDone: () => void }) {
  const { submit, busy } = useProjectCreation();
  return (
    <ProjectForm
      mode="create"
      busy={busy}
      onSubmit={async (payload, contract) => {
        await submit(payload, contract);
      }}
      onCancel={onDone}
      onComplete={onDone}
    />
  );
}
