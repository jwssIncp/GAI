import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/http";
import type { ProjectStatus } from "@/types/api";

/**
 * Situação da linha na lista da aba Inventário, calculada no servidor:
 * em andamento (já há itens inventariados), iniciar campo (sem itens e check list de
 * campo não 100%), em aberto, concluído ou cancelado.
 */
export type InventoryOverviewSituation =
  "in_progress" | "start_field" | "open" | "finished" | "cancelled";

export interface InventoryOverviewItem {
  project_id: number;
  project_name: string;
  project_code: string | null;
  project_status: ProjectStatus;
  segment: string | null;
  state: string | null;
  year: number | null;
  /** Nulo sem permissão de contratos. */
  contract_items: number | null;
  inventoried_items: number;
  found_pct: string | null;
  /** Serviços contratados; nulo sem permissão de contratos. */
  services: string[] | null;
  situation: InventoryOverviewSituation;
  finished_at: string | null;
}
export interface InventoryOverview {
  items: InventoryOverviewItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  open: number;
}
export interface InventoryOverviewParams {
  search?: string;
  open_only?: boolean;
  page: number;
  page_size: number;
}

export const inventoryOverviewApi = {
  list: (params: InventoryOverviewParams) =>
    api
      .get<InventoryOverview>("/inventory-overview", { params })
      .then((r) => r.data),
};

export function useInventoryOverview(params: InventoryOverviewParams) {
  return useQuery({
    queryKey: ["inventory-overview", "list", params],
    queryFn: () => inventoryOverviewApi.list(params),
    placeholderData: (previous) => previous,
  });
}
