import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/http";
import type { ProjectStatus } from "@/types/api";

export type FieldHighlightColor = "yellow" | "purple";

/** Uma linha da lista geral de Pendências - Campo (um projeto em operação). */
export interface FieldOverviewItem {
  project_id: number;
  project_name: string;
  project_code: string | null;
  project_status: ProjectStatus;
  company_name: string | null;
  state: string | null;
  year: number | null;
  checklist: {
    id: number;
    title: string;
    status: "open" | "completed" | "archived";
    revision: number;
    completed_at: string | null;
    done: number;
    total: number;
  } | null;
  highlight: { color: FieldHighlightColor | null; revision: number };
}
export interface FieldOverview {
  items: FieldOverviewItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  kpis: { open_projects: number; in_progress: number; completed: number };
}
export interface FieldOverviewParams {
  search?: string;
  pending_only?: boolean;
  page: number;
  page_size: number;
}

export const fieldOverviewKeys = {
  all: ["field-overview"] as const,
  list: (params: FieldOverviewParams) =>
    ["field-overview", "list", params] as const,
  openSummary: ["field-overview", "open-summary"] as const,
};

export const fieldOverviewApi = {
  list: (params: FieldOverviewParams) =>
    api
      .get<FieldOverview>("/field-coordination", { params })
      .then((r) => r.data),
  openSummary: () =>
    api
      .get<{ open: number }>("/field-coordination/open-summary")
      .then((r) => r.data),
  /** Cria o check list automático dos projetos que ainda não têm (idempotente). */
  ensure: () =>
    api
      .post<{ created: number }>("/field-coordination/ensure", {})
      .then((r) => r.data),
  setHighlight: (
    project: number,
    color: FieldHighlightColor | null,
    revision: number,
  ) =>
    api
      .put<{ color: FieldHighlightColor | null; revision: number }>(
        `/projects/${project}/field-highlight`,
        { color, revision },
      )
      .then((r) => r.data),
};

/** Ciclo do destaque, como no sistema anterior: normal → amarelo → roxo → normal. */
export function nextHighlight(
  color: FieldHighlightColor | null,
): FieldHighlightColor | null {
  return color === null ? "yellow" : color === "yellow" ? "purple" : null;
}

export function useFieldOverview(params: FieldOverviewParams) {
  return useQuery({
    queryKey: fieldOverviewKeys.list(params),
    queryFn: () => fieldOverviewApi.list(params),
    placeholderData: (previous) => previous,
  });
}

/** Projetos em operação com check list de campo ainda não 100% (aviso ⚠ do menu). */
export function useOpenFieldChecklists(enabled: boolean) {
  return useQuery({
    queryKey: fieldOverviewKeys.openSummary,
    queryFn: fieldOverviewApi.openSummary,
    retry: false,
    enabled,
    staleTime: 60_000,
  });
}
