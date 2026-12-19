import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { transferableAbortController } from "node:util";
import { render, screen, waitFor, within } from "@testing-library/react";
import baseUserEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/http";
import { AuthContext, type AuthState } from "@/features/auth/AuthContext";
import type { CurrentUser, Project } from "@/types/api";
import { ProjectsPage } from "./ProjectsPage";
import { ProjectCreatePage } from "./ProjectCreatePage";
import { announceCompanyCreated } from "@/features/companies/companyCreatedChannel";

// Sem pausa entre as teclas: a suíte digita muitos campos e a pausa padrão só deixava os testes lentos.
let userEvent = baseUserEvent.setup({ delay: null });

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  createWithContract: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  options: vi.fn(),
  organizationsList: vi.fn(),
  organizationGet: vi.fn(),
  contractsList: vi.fn(),
  segmentOptions: vi.fn(),
  financeOverview: vi.fn(),
  companyUnits: vi.fn(),
}));
vi.mock(
  "@/features/finance-settings/financeSettingsApi",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/features/finance-settings/financeSettingsApi")
      >();
    return {
      ...actual,
      financeSettingsApi: {
        ...actual.financeSettingsApi,
        overview: mocks.financeOverview,
      },
    };
  },
);
vi.mock("@/api/endpoints", () => ({
  projectsApi: {
    list: mocks.list,
    create: mocks.create,
    createWithContract: mocks.createWithContract,
    get: mocks.get,
    update: mocks.update,
    options: mocks.options,
  },
  organizationsApi: {
    list: mocks.organizationsList,
    get: mocks.organizationGet,
  },
  companyUnitsApi: { list: mocks.companyUnits },
}));
vi.mock("@/features/contracts/contractsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/contracts/contractsApi")>();
  return {
    ...actual,
    contractsApi: {
      ...actual.contractsApi,
      list: mocks.contractsList,
      segmentOptions: mocks.segmentOptions,
    },
  };
});
const project: Project = {
  id: 10,
  organization_id: 1,
  company_id: 3,
  company_name: "Empresa Alpha",
  code: "PRJ-ALPHA",
  name: "Projeto Alpha",
  status: "draft",
  start_date: null,
  end_date: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};
const permissions = ["projects:read", "projects:create", "projects:update"].map(
  (key) => ({ key, scope: "ORGANIZATION" as const }),
);
const user: CurrentUser = {
  id: 1,
  login: "operador",
  email: "operador@gai.local",
  status: "ACTIVE",
  organization_id: 1,
  permissions,
  role_assignments: [
    {
      assignment_id: 1,
      role_id: 4,
      role_name: "Projetos",
      role_type: "ORGANIZATION",
      organization_id: 1,
      assigned_at: "2026-01-01",
    },
  ],
};
function renderPage(initial = "/app/projects/new", sessionUser = user) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const auth: AuthState = {
    user: sessionUser,
    accessToken: "token",
    expiresAt: "2099-01-01T00:00:00.000Z",
    bootstrapping: false,
    login: vi.fn(),
    logout: vi.fn(),
    restore: vi.fn(),
  };
  const router = createMemoryRouter(
    [
      { path: "/app/projects", element: <ProjectsPage /> },
      { path: "/app/projects/new", element: <ProjectCreatePage /> },
      { path: "/app/dashboard", element: <h1>Dashboard</h1> },
      {
        path: "/app/projects/:id/summary",
        element: <h1>Resumo do projeto</h1>,
      },
    ],
    { initialEntries: [initial] },
  );
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}
async function fillGeneral() {
  await screen.findByRole("option", { name: "Empresa Alpha" });
  await userEvent.selectOptions(
    screen.getByLabelText("Empresa contratante"),
    "3",
  );
  await userEvent.type(
    screen.getByLabelText("Nome do projeto"),
    "  Projeto Novo  ",
  );
}
async function openDetails() {
  await userEvent.click(screen.getByRole("button", { name: /Mais detalhes/ }));
}
const contractFixture = {
  id: 7,
  projectId: 10,
  revision: 2,
  data: {
    number: "CT-2026-01",
    company_id: 3,
    contracted_on: "2026-12-01",
    starts_on: null,
    ends_on: null,
    original_value: "48000.00",
    current_value: "50000.00",
    currency: "BRL",
    contracting_type: null,
    segment: "Saúde",
    client_sector: "private",
    commercial_origin: null,
    commercial_origin_code: null,
    expenses_paid_by: "client",
    tags_paid_by: null,
    payment_plan: {
      mode: "percentages",
      installments: 3,
      percentages: ["50.00", "30.00", "20.00"],
    },
    recurring: true,
    services: ["Inventário", "CPC 27"],
    estimated_assets: 1200,
    scope: null,
    commercial_terms: null,
    status: "draft",
    current_ends_on: null,
    current_scope: null,
    company_name: "Empresa Alpha",
    company_state: "MG",
  },
};
const withContracts: CurrentUser = {
  ...user,
  permissions: [
    ...permissions,
    ...["contracts:read", "contracts:edit"].map((key) => ({
      key,
      scope: "ORGANIZATION" as const,
    })),
  ],
};
describe("Project registration and management", () => {
  beforeEach(() => {
    userEvent = baseUserEvent.setup({ delay: null });
    vi.clearAllMocks();
    mocks.contractsList.mockResolvedValue([]);
    mocks.segmentOptions.mockResolvedValue(["Governo", "Saúde"]);
    vi.stubGlobal("AbortController", function () {
      return transferableAbortController();
    });
    mocks.list.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 20,
      total_items: 0,
      total_pages: 0,
      status_counts: {},
    });
    mocks.options.mockImplementation(async (_purpose, params) => ({
      organization_id: params.organization_id || 1,
      items:
        params.resource === "users"
          ? [{ id: 8, name: "Responsável Alpha" }]
          : params.organization_id === 2
            ? [{ id: 4, name: "Empresa Beta" }]
            : [{ id: 3, name: "Empresa Alpha" }],
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
    }));
    mocks.organizationsList.mockResolvedValue({
      items: [
        { id: 1, legal_name: "Organização Alpha" },
        { id: 2, legal_name: "Organização Beta" },
      ],
      page: 1,
      page_size: 20,
      total_items: 2,
      total_pages: 1,
    });
    mocks.organizationGet.mockResolvedValue({
      id: 1,
      legal_name: "Organização Alpha",
    });
    mocks.create.mockResolvedValue(project);
    mocks.createWithContract.mockResolvedValue({ project, contract_id: 5 });
    mocks.get.mockResolvedValue(project);
    mocks.update.mockResolvedValue(project);
  });
  it("escolhe as unidades atendidas já na criação", async () => {
    const unit = (id: number, name: string, code: string | null = null) => ({
      id,
      organization_id: 1,
      company_id: 3,
      name,
      code,
      status: "active",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    mocks.companyUnits.mockResolvedValue({
      items: [unit(21, "Matriz", "MTZ"), unit(22, "Filial Norte")],
      page: 1,
      page_size: 100,
      total_items: 2,
      total_pages: 1,
    });
    renderPage("/app/projects/new", {
      ...user,
      permissions: [
        ...permissions,
        ...["project-units:assign", "company-units:read"].map((key) => ({
          key,
          scope: "ORGANIZATION" as const,
        })),
      ],
    });
    await fillGeneral();
    const units = await screen.findByRole("group", {
      name: /Unidades atendidas/,
    });
    expect(mocks.companyUnits).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ status: "active" }),
    );
    await userEvent.click(
      within(units).getByRole("checkbox", { name: "Matriz (MTZ)" }),
    );
    expect(units).toHaveAccessibleName(/1 escolhida/);
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      company_id: 3,
      unit_ids: [21],
    });
  });
  it("sem permissão de vincular unidades, a criação não mostra nem busca unidades", async () => {
    renderPage();
    await fillGeneral();
    expect(
      screen.queryByRole("group", { name: /Unidades atendidas/ }),
    ).toBeNull();
    expect(mocks.companyUnits).not.toHaveBeenCalled();
  });
  it("cria em uma tela só, sem organização do cliente nem companies:read, e abre o projeto", async () => {
    renderPage();
    await fillGeneral();
    expect(
      screen.queryByRole("combobox", { name: "Organização" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Etapas do cadastro" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      name: "Projeto Novo",
      company_id: 3,
    });
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("organization_id");
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("status");
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("unit_ids");
    expect(mocks.createWithContract).not.toHaveBeenCalled();
    expect(mocks.options).toHaveBeenCalledWith(
      "create",
      expect.objectContaining({
        organization_id: undefined,
        resource: "companies",
      }),
    );
  });
  it("valida a empresa e mantém o que foi digitado", async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Criar projeto" }),
    );
    expect(await screen.findByText("Selecione a empresa")).toBeInTheDocument();
    await fillGeneral();
    await openDetails();
    await userEvent.type(
      screen.getByLabelText("Descrição"),
      "Descrição detalhada",
    );
    await openDetails();
    await openDetails();
    expect(screen.getByLabelText("Nome do projeto")).toHaveValue(
      "  Projeto Novo  ",
    );
    expect(screen.getByLabelText("Descrição")).toHaveValue(
      "Descrição detalhada",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("envia planejamento e tipo, sem campo de código (gerado pelo sistema)", async () => {
    renderPage();
    await fillGeneral();
    await userEvent.selectOptions(
      screen.getByLabelText("Tipo de projeto"),
      "inventory_valuation",
    );
    await screen.findAllByRole("option", { name: "Responsável Alpha" });
    await userEvent.selectOptions(
      screen.getByLabelText("Responsável pelo projeto"),
      "8",
    );
    await openDetails();
    expect(screen.queryByLabelText("Código do projeto")).toBeNull();
    await userEvent.type(
      screen.getByLabelText("Observações de planejamento"),
      "Plano de campo",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project_type: "inventory_valuation",
          responsible_user_id: 8,
          planning_notes: "Plano de campo",
        }),
      ),
    );
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("code");
  });
  it("oferece o atalho Nova empresa em nova aba só a quem pode cadastrar empresas", async () => {
    renderPage();
    await screen.findByRole("option", { name: "Empresa Alpha" });
    expect(screen.queryByRole("link", { name: /Nova empresa/ })).toBeNull();
  });
  it("seleciona a empresa cadastrada na outra aba pelo atalho", async () => {
    const withCompanies: CurrentUser = {
      ...user,
      permissions: [
        ...permissions,
        { key: "companies:create", scope: "ORGANIZATION" as const },
      ],
    };
    renderPage("/app/projects/new", withCompanies);
    const link = await screen.findByRole("link", { name: /Nova empresa/ });
    expect(link).toHaveAttribute("href", "/app/companies/new");
    expect(link).toHaveAttribute("target", "_blank");
    await screen.findByRole("option", { name: "Empresa Alpha" });
    mocks.options.mockImplementation(async (_purpose, params) => ({
      organization_id: 1,
      items:
        params.resource === "users"
          ? [{ id: 8, name: "Responsável Alpha" }]
          : [
              { id: 3, name: "Empresa Alpha" },
              { id: 7, name: "Empresa Nova" },
            ],
      page: 1,
      page_size: 20,
      total_items: 2,
      total_pages: 1,
    }));
    announceCompanyCreated({ id: 7, name: "Empresa Nova", organization_id: 1 });
    await waitFor(() =>
      expect(screen.getByLabelText("Empresa contratante")).toHaveValue("7"),
    );
    await userEvent.type(screen.getByLabelText("Nome do projeto"), "Projeto X");
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ company_id: 7 }),
      ),
    );
  });
  it("blocks inconsistent planned dates", async () => {
    renderPage();
    await fillGeneral();
    await userEvent.type(
      screen.getByLabelText("Início previsto"),
      "2026-11-30",
    );
    await userEvent.type(
      screen.getByLabelText("Término previsto"),
      "2026-11-03",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("A data final deve ser maior ou igual a inicial"),
    ).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("edita na janela lateral, limpa opcionais e mantém organização, empresa e situação", async () => {
    mocks.get.mockResolvedValue({
      ...project,
      description: "Texto anterior",
      start_date: "2026-01-01",
      end_date: "2026-02-01",
    });
    renderPage("/app/projects?edit=10");
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    await within(drawer).findByLabelText("Nome do projeto");
    expect(within(drawer).getByText(/Empresa Alpha/)).toBeInTheDocument();
    await userEvent.clear(within(drawer).getByLabelText("Descrição"));
    await userEvent.clear(within(drawer).getByLabelText("Início previsto"));
    await userEvent.clear(within(drawer).getByLabelText("Término previsto"));
    await userEvent.type(
      within(drawer).getByLabelText("Observações de planejamento"),
      "Plano revisado",
    );
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    const payload = mocks.update.mock.calls[0][1];
    expect(payload).toMatchObject({
      description: null,
      start_date: null,
      end_date: null,
      planning_notes: "Plano revisado",
    });
    for (const field of ["organization_id", "company_id", "status"])
      expect(payload).not.toHaveProperty(field);
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Editar projeto" }),
      ).not.toBeInTheDocument(),
    );
  });
  it("abre Mais detalhes no erro de campo sem perder o que foi digitado", async () => {
    mocks.create.mockRejectedValue(
      new ApiError(400, {
        code: "VALIDATION_ERROR",
        message: "Dados inválidos",
        details: [
          { field: "planning_notes", message: "Revise as observações" },
        ],
      }),
    );
    renderPage();
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(await screen.findByText("Revise as observações")).toBeVisible();
    expect(
      screen.getByRole("button", { name: /Mais detalhes/ }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Nome do projeto")).toHaveValue(
      "  Projeto Novo  ",
    );
  });
  it("handles generic API failures and allows a retry", async () => {
    mocks.create.mockRejectedValueOnce(
      new Error("Servidor temporariamente indisponível"),
    );
    renderPage();
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("Servidor temporariamente indisponível"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Resumo do projeto" }),
    ).toBeInTheDocument();
  });
  it("requires confirmation before discarding and can keep editing", async () => {
    renderPage();
    await fillGeneral();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      await screen.findByRole("heading", { name: "Descartar alterações?" }),
    ).toBeInTheDocument();
    // ConfirmDialog: "Voltar" fecha sem descartar.
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByLabelText("Nome do projeto")).toHaveValue(
      "  Projeto Novo  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(
      await screen.findByRole("heading", { name: "Painel Geral" }),
    ).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("prevents double submission while the request is pending", async () => {
    let resolve!: (value: Project) => void;
    mocks.create.mockReturnValue(
      new Promise<Project>((done) => {
        resolve = done;
      }),
    );
    renderPage();
    await fillGeneral();
    await userEvent.dblClick(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Criar projeto" }),
    ).toBeDisabled();
    resolve(project);
    await screen.findByRole("heading", { name: "Resumo do projeto" });
  });
  it("cria pela janela lateral da lista e continua no Painel Geral", async () => {
    renderPage("/app/projects");
    await userEvent.click(
      await screen.findByRole("button", { name: "Novo projeto" }),
    );
    const drawer = await screen.findByRole("dialog", { name: "Novo projeto" });
    await fillGeneral();
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Criar projeto" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Novo projeto" }),
      ).not.toBeInTheDocument(),
    );
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { name: "Painel Geral" }),
    ).toBeInTheDocument();
  });
  it("cria o projeto com os dados comerciais numa única gravação", async () => {
    renderPage("/app/projects/new", withContracts);
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar dados comerciais" }),
    );
    await userEvent.type(
      screen.getByLabelText("Data do contrato"),
      "2026-12-01",
    );
    await userEvent.type(
      screen.getByLabelText("Valor do contrato (R$)"),
      "48.000,00",
    );
    const segment = screen.getByLabelText("Segmento");
    await waitFor(() => expect(segment).toHaveAttribute("list"));
    const suggestions = document.getElementById(segment.getAttribute("list")!);
    expect(
      [...suggestions!.querySelectorAll("option")].map((o) => o.value),
    ).toEqual(["Governo", "Saúde"]);
    await userEvent.type(segment, "SAÚDE");
    await userEvent.selectOptions(
      screen.getByLabelText("Natureza do cliente"),
      "public",
    );
    await userEvent.type(
      screen.getByLabelText("Quantidade estimada de itens"),
      "1200",
    );
    expect(screen.getByText(/Valor por item: R\$\s*40,00/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Inventário" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "CPC 27" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Cliente recorrente" }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Despesas por conta de"),
      "client",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.createWithContract).toHaveBeenCalledTimes(1);
    const sent = mocks.createWithContract.mock.calls[0][0];
    expect(sent.project).toMatchObject({ name: "Projeto Novo", company_id: 3 });
    expect(sent.contract).toMatchObject({
      number: null,
      contracted_on: "2026-12-01",
      original_value: "48000.00",
      segment: "SAÚDE",
      client_sector: "public",
      estimated_assets: 1200,
      services: ["Inventário", "CPC 27"],
      recurring: true,
      expenses_paid_by: "client",
      tags_paid_by: null,
      payment_plan: null,
    });
  });
  it("vigência informada vai no contrato e a origem Recorrente marca o cliente recorrente", async () => {
    mocks.financeOverview.mockResolvedValue({
      current: {
        values: {
          commercial_origins: [
            {
              code: "prospection",
              label: "Prospecção",
              commission_pct: "6.00",
            },
            { code: "recurring", label: "Recorrente", commission_pct: "4.00" },
          ],
        },
      },
    });
    renderPage("/app/projects/new", {
      ...withContracts,
      permissions: [
        ...(withContracts.permissions ?? []),
        { key: "finance-settings:read", scope: "ORGANIZATION" },
      ],
    });
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar dados comerciais" }),
    );
    await userEvent.type(
      screen.getByLabelText("Início da vigência"),
      "2027-01-10",
    );
    await userEvent.type(
      screen.getByLabelText("Fim da vigência"),
      "2026-12-31",
    );
    const recurring = screen.getByRole("checkbox", {
      name: "Cliente recorrente",
    });
    expect(recurring).not.toBeChecked();
    await userEvent.selectOptions(
      await screen.findByLabelText("Origem"),
      "recurring",
    );
    expect(recurring).toBeChecked();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText(
        "O fim da vigência do contrato não pode ser anterior ao início.",
      ),
    ).toBeInTheDocument();
    expect(mocks.createWithContract).not.toHaveBeenCalled();
    const ends = screen.getByLabelText("Fim da vigência");
    await userEvent.clear(ends);
    await userEvent.type(ends, "2027-06-30");
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.createWithContract.mock.calls[0][0].contract).toMatchObject({
      starts_on: "2027-01-10",
      ends_on: "2027-06-30",
      commercial_origin_code: "recurring",
      recurring: true,
    });
  });
  it("na edição mostra os dados comerciais do contrato só para leitura", async () => {
    mocks.get.mockResolvedValue(project);
    mocks.contractsList.mockResolvedValue([contractFixture]);
    renderPage("/app/projects?edit=10", withContracts);
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    const summary = await within(drawer).findByLabelText(
      "Dados comerciais do contrato",
    );
    expect(mocks.contractsList).toHaveBeenCalledWith(10);
    for (const text of [
      "CT-2026-01",
      "Rascunho",
      "01/12/2026",
      "Saúde",
      "Privada",
      "1.200",
      "3 parcelas: 50% · 30% · 20%",
      "Inventário, CPC 27, Cliente recorrente",
    ])
      expect(within(summary).getByText(text)).toBeInTheDocument();
    expect(within(summary).getByText(/R\$\s*50\.000,00/)).toBeInTheDocument();
    expect(within(drawer).getByRole("note")).toHaveTextContent(
      "Para o contrato ficar ativo falta informar: início da vigência, fim da vigência.",
    );
    expect(
      within(drawer).getByRole("link", { name: "Abrir contratos do projeto" }),
    ).toHaveAttribute("href", "/app/projects/10/contracts");
    expect(
      within(drawer).queryByLabelText("Valor do contrato (R$)"),
    ).toBeNull();
    // Sem permissão de comissões, não oferece o atalho.
    expect(
      within(drawer).queryByRole("link", {
        name: "Registrar comissão de parceiro",
      }),
    ).toBeNull();
  });
  it("com permissão de comissões, o resumo oferece registrar a comissão do parceiro", async () => {
    mocks.get.mockResolvedValue(project);
    mocks.contractsList.mockResolvedValue([contractFixture]);
    renderPage("/app/projects?edit=10", {
      ...withContracts,
      permissions: [
        ...(withContracts.permissions ?? []),
        ...["commissions:read", "commissions:edit"].map((key) => ({
          key,
          scope: "ORGANIZATION" as const,
        })),
      ],
    });
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    expect(
      await within(drawer).findByRole("link", {
        name: "Registrar comissão de parceiro",
      }),
    ).toHaveAttribute("href", "/app/finance/commissions?project_id=10&new=1");
  });
  it("na edição de projeto sem contrato oferece cadastrar o contrato", async () => {
    mocks.get.mockResolvedValue(project);
    renderPage("/app/projects?edit=10", withContracts);
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    expect(
      await within(drawer).findByText(/Este projeto ainda não tem contrato/),
    ).toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Cadastrar contrato" }),
    ).toHaveAttribute("href", "/app/projects/10/contracts");
  });
  it("sem permissão de contrato a edição não busca nem mostra o contrato", async () => {
    mocks.get.mockResolvedValue(project);
    renderPage("/app/projects?edit=10");
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    await within(drawer).findByLabelText("Nome do projeto");
    expect(within(drawer).queryByText("Dados comerciais")).toBeNull();
    expect(mocks.contractsList).not.toHaveBeenCalled();
  });
  it("sem permissão de contrato não oferece dados comerciais", async () => {
    renderPage();
    await fillGeneral();
    expect(
      screen.queryByRole("button", { name: "Adicionar dados comerciais" }),
    ).not.toBeInTheDocument();
  });
  it("dados comerciais removidos antes de salvar não criam contrato", async () => {
    renderPage("/app/projects/new", withContracts);
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar dados comerciais" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Remover" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.createWithContract).not.toHaveBeenCalled();
  });
  it("clears organization-bound company and responsible selections for PLATFORM_ADMIN", async () => {
    const platform: CurrentUser = {
      ...user,
      organization_id: null,
      role_assignments: [
        {
          assignment_id: 1,
          role_id: 1,
          role_key: "PLATFORM_ADMIN",
          role_name: "Plataforma",
          role_type: "SYSTEM",
          organization_id: null,
          assigned_at: "2026-01-01",
        },
      ],
    };
    renderPage("/app/projects/new", platform);
    await userEvent.click(
      await screen.findByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("Selecione a organização"),
    ).toBeInTheDocument();
    await screen.findByRole("option", { name: "Organização Alpha" });
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Organização" }),
      "1",
    );
    await fillGeneral();
    const responsible = await screen.findByLabelText(
      "Responsável pelo projeto",
    );
    await within(responsible).findByRole("option", {
      name: "Responsável Alpha",
    });
    await userEvent.selectOptions(responsible, "8");
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Organização" }),
      "2",
    );
    expect(screen.getByLabelText("Empresa contratante")).toHaveValue("");
    expect(screen.getByLabelText("Responsável pelo projeto")).toHaveValue("");
    await screen.findByRole("option", { name: "Empresa Beta" });
    await userEvent.selectOptions(
      screen.getByLabelText("Empresa contratante"),
      "4",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organization_id: 2,
          company_id: 4,
          responsible_user_id: null,
        }),
      ),
    );
  });
  it("shows real company names, filtered indicators and forwards filter/sort parameters", async () => {
    mocks.list.mockResolvedValue({
      items: [project],
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
      status_counts: { draft: 1 },
    });
    renderPage(
      "/app/projects?search=Alpha&company_id=3&project_type=inventory&sort_by=code&sort_order=ASC",
    );
    expect(await screen.findByText("PRJ-ALPHA")).toBeInTheDocument();
    expect(screen.queryByText("Empresa #3")).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("Indicadores dos projetos filtrados"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.list).toHaveBeenCalledWith(
        expect.objectContaining({
          search: "Alpha",
          organization_id: 1,
          company_id: 3,
          project_type: "inventory",
          sort_by: "code",
          sort_order: "ASC",
        }),
      ),
    );
  });
  it("mostra as colunas do contrato quando a listagem traz o resumo comercial", async () => {
    mocks.list.mockResolvedValue({
      items: [
        {
          ...project,
          contract: {
            count: 1,
            numbers: ["C-1"],
            contracted_on: "2025-03-10",
            segments: ["Indústria"],
            currency: "BRL",
            current_value: "1500.00",
            missing_value: 0,
            estimated_assets: 1200,
            recurring: true,
            services: [],
          },
        },
        { ...project, id: 99, code: "PRJ-SEM", contract: null },
      ],
      page: 1,
      page_size: 20,
      total_items: 2,
      total_pages: 1,
      status_counts: {},
    });
    renderPage("/app/projects");
    expect(await screen.findByText(/1\.500,00/)).toBeInTheDocument();
    expect(screen.getByText("1.200")).toBeInTheDocument();
    expect(screen.getByText("Indústria")).toBeInTheDocument();
    expect(screen.getByText("10/03/2025")).toBeInTheDocument();
    expect(screen.getAllByText("Sem contrato")).toHaveLength(1);
    expect(
      screen.getByRole("columnheader", { name: "Data do contrato" }),
    ).toBeInTheDocument();
  });
  it("não mostra colunas do contrato para quem não lê contratos", async () => {
    mocks.list.mockResolvedValue({
      items: [project],
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
      status_counts: {},
    });
    renderPage("/app/projects");
    expect(await screen.findByText("PRJ-ALPHA")).toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: "Data do contrato" }),
    ).not.toBeInTheDocument();
  });
  it("resets company pagination when the platform administrator changes organization", async () => {
    // Só as empresas têm duas páginas; os responsáveis (na mesma tela) têm uma.
    mocks.options.mockImplementation(async (_purpose, params) =>
      params.resource === "users"
        ? {
            organization_id: params.organization_id,
            items: [{ id: 8, name: "Responsável Alpha" }],
            page: 1,
            page_size: 20,
            total_items: 1,
            total_pages: 1,
          }
        : {
            organization_id: params.organization_id,
            items: [
              {
                id: params.organization_id === 2 ? 4 : 3,
                name:
                  params.organization_id === 2
                    ? "Empresa Beta"
                    : "Empresa Alpha",
              },
            ],
            page: params.page ?? 1,
            page_size: 20,
            total_items: 40,
            total_pages: 2,
          },
    );
    const platform: CurrentUser = {
      ...user,
      organization_id: null,
      role_assignments: [
        {
          assignment_id: 1,
          role_id: 1,
          role_key: "PLATFORM_ADMIN",
          role_name: "Plataforma",
          role_type: "SYSTEM",
          organization_id: null,
          assigned_at: "2026-01-01",
        },
      ],
    };
    renderPage("/app/projects/new", platform);
    await screen.findByRole("option", { name: "Organização Alpha" });
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Organização" }),
      "1",
    );
    await screen.findByRole("option", { name: "Empresa Alpha" });
    await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(mocks.options).toHaveBeenCalledWith(
        "create",
        expect.objectContaining({
          organization_id: 1,
          resource: "companies",
          page: 2,
        }),
      ),
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Organização" }),
      "2",
    );
    await waitFor(() =>
      expect(mocks.options).toHaveBeenCalledWith(
        "create",
        expect.objectContaining({
          organization_id: 2,
          resource: "companies",
          page: 1,
        }),
      ),
    );
  });
  it("keeps terminal projects read-only even when requested directly", async () => {
    mocks.get.mockResolvedValue({ ...project, status: "finished" });
    renderPage("/app/projects?edit=10");
    expect(
      await screen.findByText(/somente para consulta/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome do projeto")).not.toBeInTheDocument();
  });
  it("keeps scoped options errors visible and recoverable", async () => {
    mocks.options.mockRejectedValueOnce(new Error("Sem conexão"));
    renderPage();
    expect(
      await screen.findByText(/Não foi possível carregar as opções/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Tentar novamente" }),
    );
    expect(
      await screen.findByRole("option", { name: "Empresa Alpha" }),
    ).toBeInTheDocument();
  });
});
