import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InventoryOverviewPage } from "./InventoryOverviewPage";
import {
  inventoryOverviewApi,
  type InventoryOverviewItem,
} from "./inventoryOverview";

const item = (
  overrides: Partial<InventoryOverviewItem>,
): InventoryOverviewItem => ({
  project_id: 10,
  project_name: "Projeto Alfa",
  project_code: "PRJ-1",
  project_status: "active",
  segment: "Saúde",
  state: "SP",
  year: 2026,
  contract_items: 1000,
  inventoried_items: 1200,
  found_pct: "120.0",
  services: ["Inventário", "CPC 27"],
  situation: "in_progress",
  finished_at: null,
  ...overrides,
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/app/projects/inventory"]}>
        <Routes>
          <Route
            path="/app/projects/inventory"
            element={<InventoryOverviewPage />}
          />
          <Route
            path="/app/projects/:projectId/inventory-items"
            element={<p>inventário do projeto</p>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("InventoryOverviewPage (lista de projetos da aba Inventário)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("mostra as colunas do sistema anterior, % encontrado colorido, situação e escopo", async () => {
    vi.spyOn(inventoryOverviewApi, "list").mockResolvedValue({
      items: [
        item({}),
        item({
          project_id: 11,
          project_name: "Projeto Beta",
          inventoried_items: 0,
          found_pct: null,
          situation: "start_field",
        }),
        item({
          project_id: 12,
          project_name: "Projeto Gama",
          inventoried_items: 600,
          found_pct: "60.0",
          situation: "in_progress",
        }),
        item({
          project_id: 13,
          project_name: "Projeto Delta",
          contract_items: null,
          inventoried_items: 0,
          found_pct: null,
          services: null,
          situation: "open",
        }),
        item({
          project_id: 14,
          project_name: "Projeto Ômega",
          project_status: "finished",
          situation: "finished",
          found_pct: "100.0",
        }),
      ],
      page: 1,
      page_size: 20,
      total: 5,
      total_pages: 1,
      open: 4,
    });
    renderPage();
    const table = await screen.findByRole("table", {
      name: "Projetos do inventário",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual([
      "Projetos",
      "Qtde Itens Contrato",
      "Qtde Itens Inventariados",
      "% Encontrado",
      "Situação",
      "Escopo",
    ]);
    expect(screen.getByText("5 projeto(s) · 4 em aberto")).toBeInTheDocument();
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("1.000");
    expect(rows[0]).toHaveTextContent("1.200");
    const over = within(rows[0]).getByText("120,0%");
    expect(over).toHaveClass("text-destructive");
    expect(over).toHaveAttribute(
      "title",
      "Itens inventariados acima da quantidade do contrato",
    );
    expect(
      within(rows[0]).getByText("● Inventário em andamento"),
    ).toBeInTheDocument();
    expect(rows[0].className).toMatch(/emerald/);
    expect(within(rows[1]).getByText("⚠ Iniciar campo")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Nenhum item")).toBeInTheDocument();
    expect(rows[1].className).toMatch(/amber/);
    expect(within(rows[2]).getByText("60,0%")).toHaveClass("text-amber-700");
    expect(within(rows[3]).getByText("Em aberto")).toBeInTheDocument();
    expect(within(rows[4]).getByText("100,0%")).toHaveClass("text-emerald-700");
    expect(within(rows[4]).getByText("Concluído")).toBeInTheDocument();
    // Escopo: os seis serviços, marcando os contratados; sem permissão de contratos, "—".
    const scope = within(rows[0]).getByRole("list", { name: "Escopo" });
    expect(within(scope).getAllByRole("listitem")).toHaveLength(6);
    expect(
      within(scope).getByText("Inventário").closest("li"),
    ).toHaveTextContent("Contratado: Inventário");
    expect(within(scope).getByText("Vistoria").closest("li")).toHaveTextContent(
      "Não contratado: Vistoria",
    );
    expect(within(rows[3]).queryByRole("list", { name: "Escopo" })).toBeNull();
  });

  it("busca e Somente em aberto vão ao servidor; clicar abre o inventário do projeto", async () => {
    const list = vi.spyOn(inventoryOverviewApi, "list").mockResolvedValue({
      items: [item({})],
      page: 1,
      page_size: 20,
      total: 1,
      total_pages: 1,
      open: 1,
    });
    const ui = userEvent.setup();
    renderPage();
    await screen.findByRole("table", { name: "Projetos do inventário" });
    await ui.click(screen.getByRole("checkbox", { name: "Somente em aberto" }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ open_only: true, page: 1 }),
      ),
    );
    await ui.type(
      screen.getByRole("searchbox", {
        name: "Buscar projeto, segmento, UF ou ano",
      }),
      "sp",
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "sp" }),
      ),
    );
    await ui.click(screen.getByRole("button", { name: "Projeto Alfa" }));
    expect(
      await screen.findByText("inventário do projeto"),
    ).toBeInTheDocument();
  });

  it("lista vazia e erro com nova tentativa", async () => {
    const list = vi
      .spyOn(inventoryOverviewApi, "list")
      .mockRejectedValueOnce(new Error("Falha ao carregar"))
      .mockResolvedValue({
        items: [],
        page: 1,
        page_size: 20,
        total: 0,
        total_pages: 0,
        open: 0,
      });
    const ui = userEvent.setup();
    renderPage();
    await ui.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(
      await screen.findByText("Nenhum projeto cadastrado"),
    ).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
