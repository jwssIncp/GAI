import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthState } from "@/features/auth/AuthContext";
import type { CurrentUser } from "@/types/api";
import { FieldOverviewPage } from "./FieldOverviewPage";
import {
  fieldOverviewApi,
  type FieldOverview,
  type FieldOverviewItem,
} from "./fieldOverview";

const item = (overrides: Partial<FieldOverviewItem>): FieldOverviewItem => ({
  project_id: 10,
  project_name: "Projeto Alfa",
  project_code: "PRJ-ALFA",
  project_status: "active",
  company_name: "Empresa Alfa",
  state: "MG",
  year: 2026,
  checklist: {
    id: 5,
    title: "Check list - Campo",
    status: "open",
    revision: 4,
    completed_at: null,
    done: 3,
    total: 8,
  },
  highlight: { color: null, revision: 0 },
  ...overrides,
});
const page = (items: FieldOverviewItem[]): FieldOverview => ({
  items,
  page: 1,
  page_size: 20,
  total: items.length,
  total_pages: 1,
  kpis: { open_projects: 7, in_progress: 5, completed: 2 },
});

function renderPage(keys = ["read", "edit"]) {
  const user: CurrentUser = {
    id: 2,
    login: "ana",
    email: "ana@example.test",
    status: "ACTIVE",
    organization_id: 1,
    permissions: keys.map((key) => ({
      key: `field-coordination:${key}`,
      scope: "ORGANIZATION" as const,
    })),
    role_assignments: [],
  };
  const auth: AuthState = {
    user,
    accessToken: "synthetic",
    expiresAt: "2099-01-01",
    bootstrapping: false,
    login: vi.fn(),
    logout: vi.fn(),
    restore: vi.fn(),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={["/app/projects/field"]}>
          <Routes>
            <Route path="/app/projects/field" element={<FieldOverviewPage />} />
            <Route
              path="/app/projects/:projectId/field-coordination"
              element={<p>check list do projeto</p>}
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe("FieldOverviewPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("lista os projetos com indicadores, situação, progresso e Check list 100%, e cria o que falta ao abrir", async () => {
    const list = vi.spyOn(fieldOverviewApi, "list").mockResolvedValue(
      page([
        item({}),
        item({
          project_id: 11,
          project_name: "Projeto Beta",
          checklist: {
            id: 6,
            title: "Check list - Campo",
            status: "completed",
            revision: 9,
            completed_at: "2026-12-10T12:00:00Z",
            done: 8,
            total: 8,
          },
        }),
        item({ project_id: 12, project_name: "Projeto Gama", checklist: null }),
      ]),
    );
    const ensure = vi
      .spyOn(fieldOverviewApi, "ensure")
      .mockResolvedValue({ created: 1 });
    renderPage();
    const table = await screen.findByRole("table", {
      name: "Pendências - Campo",
    });
    expect(ensure).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ pending_only: true, page: 1 }),
    );
    expect(screen.getByText("Projetos em aberto").parentElement).toHaveTextContent("7");
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Projeto Alfa");
    expect(rows[1]).toHaveTextContent("MG");
    expect(rows[1]).toHaveTextContent("3 de 8");
    expect(rows[1]).toHaveTextContent("Em aberto");
    expect(rows[2]).toHaveTextContent("Check list 100%");
    expect(rows[2]).toHaveTextContent("10/12/2026");
    expect(rows[3]).toHaveTextContent("Sem check list");
    // Criou check list: a lista é recarregada.
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(1));
  });

  it("filtra por busca e por Somente com pendência e abre o check list do projeto", async () => {
    const list = vi
      .spyOn(fieldOverviewApi, "list")
      .mockResolvedValue(page([item({})]));
    vi.spyOn(fieldOverviewApi, "ensure").mockResolvedValue({ created: 0 });
    renderPage();
    await screen.findByRole("table", { name: "Pendências - Campo" });
    await userEvent.click(screen.getByLabelText("Somente com pendência"));
    await userEvent.type(
      screen.getByLabelText("Buscar projeto, empresa ou UF"),
      "alfa",
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ pending_only: false, search: "alfa" }),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Projeto Alfa" }));
    expect(await screen.findByText("check list do projeto")).toBeVisible();
    expect(window.localStorage.getItem("gai.projects.current")).toBe("10");
  });

  it("troca o destaque normal → amarelo → roxo → normal com a revisão da linha", async () => {
    vi.spyOn(fieldOverviewApi, "list").mockResolvedValue(
      page([
        item({}),
        item({
          project_id: 11,
          project_name: "Projeto Beta",
          highlight: { color: "purple", revision: 2 },
        }),
      ]),
    );
    vi.spyOn(fieldOverviewApi, "ensure").mockResolvedValue({ created: 0 });
    const set = vi
      .spyOn(fieldOverviewApi, "setHighlight")
      .mockResolvedValue({ color: "yellow", revision: 1 });
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Destaque de Projeto Alfa: nenhum. Trocar",
      }),
    );
    expect(set).toHaveBeenCalledWith(10, "yellow", 0);
    await userEvent.click(
      screen.getByRole("button", { name: "Destaque de Projeto Beta: Roxo. Trocar" }),
    );
    expect(set).toHaveBeenLastCalledWith(11, null, 2);
  });

  it("só consulta: não cria check list nem troca destaque", async () => {
    vi.spyOn(fieldOverviewApi, "list").mockResolvedValue(
      page([item({ highlight: { color: "yellow", revision: 1 } })]),
    );
    const ensure = vi.spyOn(fieldOverviewApi, "ensure");
    renderPage(["read"]);
    const table = await screen.findByRole("table", {
      name: "Pendências - Campo",
    });
    expect(ensure).not.toHaveBeenCalled();
    expect(within(table).queryByRole("button", { name: /Destaque/ })).toBeNull();
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Amarelo");
  });
});
