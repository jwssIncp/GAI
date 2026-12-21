import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { projectsApi } from "@/api/endpoints";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/base/States";
import { formatDateTime } from "@/utils/format";
import type { Project } from "@/types/api";
import { userLabel } from "@/utils/userName";

/** Histórico do cadastro, recolhido: só busca as alterações quando é aberto. */
export function ProjectRegistrationHistory({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      id="historico"
      className="premium-panel scroll-mt-52 p-5 sm:p-6"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        Histórico do cadastro
      </summary>
      {open ? <HistoryList project={project} /> : null}
    </details>
  );
}

function HistoryList({ project }: { project: Project }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["projects", "history", project.id, page],
    queryFn: () => projectsApi.history(project.id, page),
  });
  return (
    <div className="mt-4">
      {history.isLoading ? <LoadingState label="Carregando histórico" /> : null}
      {history.isError ? (
        <ErrorState
          message="Não foi possível carregar o histórico."
          onRetry={() => void history.refetch()}
        />
      ) : null}
      {history.data?.items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Nenhuma alteração registrada.
        </p>
      ) : null}
      <div className="mt-4 grid gap-3">
        {history.data?.items.map((entry) => (
          <details
            key={entry.id}
            className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-4"
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {operationLabels[entry.operation] || entry.operation} ·{" "}
              {formatDateTime(entry.created_at)} ·{" "}
              {entry.performed_by
                ? userLabel(entry.performed_by_name)
                : "Sistema"}
            </summary>
            <dl className="mt-4 grid gap-3 text-sm">
              {Object.entries(entry.changes).map(([key, change]) => (
                <div
                  key={key}
                  className="min-w-0 border-t border-border/50 pt-3"
                >
                  <dt className="font-semibold">{fieldLabels[key] || key}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                    {displayValue(change.before)} → {displayValue(change.after)}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
      {(history.data?.total_pages ?? 0) > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
          <Button
            type="button"
            variant="secondary"
            disabled={page <= 1 || history.isFetching}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <span>
            Página {page} de {history.data?.total_pages}
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={
              page >= (history.data?.total_pages ?? 1) || history.isFetching
            }
            onClick={() => setPage(page + 1)}
          >
            Próxima
          </Button>
        </div>
      ) : null}
    </div>
  );
}
function displayValue(value: unknown): string {
  return value == null
    ? "Não informado"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
}
const operationLabels: Record<string, string> = {
  CREATE: "Criação",
  UPDATE: "Atualização",
  ACTIVATE: "Ativação",
  PAUSE: "Pausa",
  RESUME: "Retomada",
  FINISH: "Finalização",
  CANCEL: "Cancelamento",
  ARCHIVE: "Arquivamento",
  DEACTIVATE: "Desativação",
  REACTIVATE: "Reativação",
};
const fieldLabels: Record<string, string> = {
  project_id: "Projeto",
  organization_id: "Organização",
  company_id: "Empresa",
  name: "Nome",
  code: "Código",
  project_type: "Tipo",
  description: "Descrição",
  status: "Situação",
  start_date: "Início do inventário",
  end_date: "Fim do inventário",
  open_reason: "Motivo (se em aberto)",
  finished_at: "Finalizado em",
  responsible_user_id: "Responsável pelo projeto",
  planning_responsible_user_id: "Responsável pelo planejamento",
  planning_notes: "Observações de planejamento",
  settings: "Configurações",
  metadata: "Metadados",
  created_by_id: "Criado por",
  created_at: "Criado em",
};
