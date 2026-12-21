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
  updateRegistration: vi.fn(),
  projectUnits: vi.fn(),
  partners: vi.fn(),
  commissionsList: vi.fn(),
  createPartner: vi.fn(),
  createCommission: vi.fn(),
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
    updateRegistration: mocks.updateRegistration,
    options: mocks.options,
  },
  organizationsApi: {
    list: mocks.organizationsList,
    get: mocks.organizationGet,
  },
  companyUnitsApi: { list: mocks.companyUnits },
  projectUnitsApi: { list: mocks.projectUnits },
}));
vi.mock("@/features/commissions/commissionsApi", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/features/commissions/commissionsApi")
    >();
  return {
    ...actual,
    commissionsApi: {
      ...actual.commissionsApi,
      list: mocks.commissionsList,
      partners: mocks.partners,
      createPartner: mocks.createPartner,
      create: mocks.createCommission,
    },
  };
});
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
async function fillGeneral(company = "Empresa") {
  await screen.findByRole("option", { name: "Empresa Alpha" });
  await userEvent.selectOptions(screen.getByLabelText(company), "3");
  await userEvent.type(
    screen.getByLabelText("Nome do projeto"),
    "  Projeto Novo  ",
  );
}
async function openDetails() {
  await userEvent.click(screen.getByRole("button", { name: /Mais detalhes/ }));
}
/** Obrigatórios do Netlify quando há dados comerciais: segmento e valor (o ano vem preenchido). */
async function fillCommercial() {
  await userEvent.type(screen.getByLabelText("Segmento"), "Saúde");
  await userEvent.type(
    screen.getByLabelText("Valor do contrato (R$)"),
    "48.000,00",
  );
}
const grant = (base: CurrentUser, keys: string[]): CurrentUser => ({
  ...base,
  permissions: [
    ...(base.permissions ?? []),
    ...keys.map((key) => ({ key, scope: "ORGANIZATION" as const })),
  ],
});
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
const contractFixture = {
  id: 7,
  projectId: 10,
  revision: 2,
  data: {
    number: "CT-2026-01",
    company_id: 3,
    year: 2026,
    state: "MG",
    survey_location: "Belo Horizonte/MG",
    partner_commission: "no",
    contracted_on: "2026-12-01",
    starts_on: "2026-12-01",
    ends_on: "2027-06-30",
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
    status: "active",
    current_ends_on: "2027-06-30",
    current_scope: null,
    company_name: "Empresa Alpha",
    company_state: "MG",
  },
};
const withContracts = grant(user, ["contracts:read", "contracts:edit"]);
describe("Project registration and management", () => {
  beforeEach(() => {
    userEvent = baseUserEvent.setup({ delay: null });
    vi.clearAllMocks();
    mocks.contractsList.mockResolvedValue([]);
    mocks.segmentOptions.mockResolvedValue(["Governo", "Saúde"]);
    mocks.projectUnits.mockResolvedValue({ items: [] });
    mocks.partners.mockResolvedValue([]);
    mocks.commissionsList.mockResolvedValue({ items: [] });
    mocks.createPartner.mockResolvedValue({ id: 31, label: "Ana" });
    mocks.createCommission.mockResolvedValue({ id: 41 });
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
    mocks.updateRegistration.mockResolvedValue({ project, contract_id: null });
  });
  it("mostra os campos na mesma sequência do cadastro do Netlify", async () => {
    mocks.financeOverview.mockResolvedValue({
      current: {
        values: {
          commercial_origins: [
            { code: "recurring", label: "Recorrente", commission_pct: "4.00" },
          ],
        },
      },
    });
    renderPage(
      "/app/projects/new",
      grant(withContracts, ["finance-settings:read"]),
    );
    await screen.findByLabelText("Origem");
    const form = screen.getByRole("form", { name: "Novo projeto" });
    const expected = [
      "Nome do projeto",
      "Empresa",
      "Ano",
      "Segmento",
      "UF",
      "Tipo",
      "Origem",
      "Comissão parceiro",
      "Local da vistoria",
      "Data do contrato",
      "Valor do contrato (R$)",
      "Início do inventário",
      "Fim do inventário",
      "Data de conclusão",
      "Motivo (se em aberto)",
      "Qtde de itens no contrato",
      "Custo por placa (R$)",
      "Despesas por conta de",
      "Plaqueta por conta de",
      "Forma de pagamento",
      "Serviços e conformidade",
      "Responsável pelo lançamento",
      "Aditivo — 30 dias",
      "Mais detalhes",
    ];
    const shown = [
      ...form.querySelectorAll("label, legend, h3, button span.font-semibold"),
    ]
      .map((node) => node.textContent?.trim() ?? "")
      .filter((text) => expected.includes(text));
    expect(shown).toEqual(expected);
    // Responsável pelo lançamento: o usuário logado, sem digitação.
    expect(screen.getByLabelText("Responsável pelo lançamento")).toHaveValue(
      "operador",
    );
    expect(screen.getByLabelText("Ano")).toHaveValue(new Date().getFullYear());
    expect(screen.getByLabelText("Tipo")).toHaveValue("private");
    expect(screen.queryByLabelText("Código do projeto")).toBeNull();
  });
  it("escolhe os endereços (unidades da empresa e qtde de itens) já na criação", async () => {
    mocks.companyUnits.mockResolvedValue({
      items: [unit(21, "Matriz", "MTZ"), unit(22, "Filial Norte")],
      page: 1,
      page_size: 100,
      total_items: 2,
      total_pages: 1,
    });
    renderPage(
      "/app/projects/new",
      grant(user, ["project-units:assign", "company-units:read"]),
    );
    await fillGeneral();
    await userEvent.click(
      screen.getByRole("button", { name: "Adicionar endereços" }),
    );
    expect(mocks.companyUnits).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ status: "active" }),
    );
    await screen.findByRole("option", { name: "Matriz (MTZ)" });
    await userEvent.selectOptions(screen.getByLabelText("Unidade 1"), "21");
    await userEvent.type(screen.getAllByLabelText("Qtde de itens")[0], "300");
    expect(screen.getByText("1 unidade · 300 itens")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      company_id: 3,
      units: [{ company_unit_id: 21, estimated_assets: 300 }],
    });
  });
  it("sem permissão de vincular unidades, a criação não mostra nem busca endereços", async () => {
    renderPage();
    await fillGeneral();
    expect(
      screen.queryByRole("button", { name: "Adicionar endereços" }),
    ).toBeNull();
    expect(mocks.companyUnits).not.toHaveBeenCalled();
  });
  it("cria em uma tela só, sem permissão de contrato e sem dados comerciais", async () => {
    renderPage();
    await fillGeneral();
    expect(
      screen.queryByRole("combobox", { name: "Organização" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Ano")).toBeNull();
    expect(screen.queryByLabelText("Valor do contrato (R$)")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      name: "Projeto Novo",
      company_id: 3,
    });
    for (const field of ["organization_id", "status", "units", "code"])
      expect(mocks.create.mock.calls[0][0]).not.toHaveProperty(field);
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
  it("envia motivo em aberto, tipo e responsáveis (em Mais detalhes)", async () => {
    renderPage();
    await fillGeneral();
    await userEvent.selectOptions(
      screen.getByLabelText("Motivo (se em aberto)"),
      "report_draft",
    );
    await openDetails();
    await userEvent.selectOptions(
      screen.getByLabelText("Tipo de projeto"),
      "inventory_valuation",
    );
    await screen.findAllByRole("option", { name: "Responsável Alpha" });
    await userEvent.selectOptions(
      screen.getByLabelText("Responsável pelo projeto"),
      "8",
    );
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
          open_reason: "report_draft",
          project_type: "inventory_valuation",
          responsible_user_id: 8,
          planning_notes: "Plano de campo",
        }),
      ),
    );
  });
  it("oferece o atalho Nova empresa em nova aba só a quem pode cadastrar empresas", async () => {
    renderPage();
    await screen.findByRole("option", { name: "Empresa Alpha" });
    expect(screen.queryByRole("link", { name: /Nova empresa/ })).toBeNull();
  });
  it("seleciona a empresa cadastrada na outra aba pelo atalho", async () => {
    renderPage("/app/projects/new", grant(user, ["companies:create"]));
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
      expect(screen.getByLabelText("Empresa")).toHaveValue("7"),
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
  it("bloqueia fim do inventário antes do início", async () => {
    renderPage();
    await fillGeneral();
    await userEvent.type(
      screen.getByLabelText("Início do inventário"),
      "2026-11-30",
    );
    await userEvent.type(
      screen.getByLabelText("Fim do inventário"),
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
  it("cria o projeto com os dados comerciais do Netlify numa única gravação", async () => {
    renderPage("/app/projects/new", withContracts);
    await fillGeneral();
    const segment = screen.getByLabelText("Segmento");
    await waitFor(() => expect(segment).toHaveAttribute("list"));
    await fillCommercial();
    await userEvent.selectOptions(screen.getByLabelText("UF"), "MG");
    await userEvent.selectOptions(screen.getByLabelText("Tipo"), "public");
    await userEvent.type(
      screen.getByLabelText("Local da vistoria"),
      "Belo Horizonte/MG",
    );
    await userEvent.type(
      screen.getByLabelText("Data do contrato"),
      "2026-12-01",
    );
    await userEvent.type(
      screen.getByLabelText("Qtde de itens no contrato"),
      "1200",
    );
    expect(
      (screen.getByLabelText("Custo por placa (R$)") as HTMLInputElement).value,
    ).toMatch(/R\$\s*40,00/);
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
    const sent = mocks.createWithContract.mock.calls[0][0];
    expect(sent.project).toMatchObject({ name: "Projeto Novo", company_id: 3 });
    expect(sent.contract).toMatchObject({
      year: new Date().getFullYear(),
      segment: "Saúde",
      state: "MG",
      client_sector: "public",
      survey_location: "Belo Horizonte/MG",
      partner_commission: null,
      contracted_on: "2026-12-01",
      original_value: "48000.00",
      estimated_assets: 1200,
      services: ["Inventário", "CPC 27"],
      recurring: true,
      expenses_paid_by: "client",
      tags_paid_by: null,
      payment_plan: null,
    });
  });
  it("exige ano, segmento e valor do contrato, como no Netlify", async () => {
    renderPage("/app/projects/new", withContracts);
    await fillGeneral();
    await userEvent.clear(screen.getByLabelText("Ano"));
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("Informe o ano (2010 a 2100)."),
    ).toBeVisible();
    expect(screen.getByText("Informe o segmento.")).toBeVisible();
    expect(screen.getByText("Informe o valor do contrato.")).toBeVisible();
    expect(mocks.createWithContract).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("origem Recorrente marca o cliente recorrente e a vigência é validada", async () => {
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
    renderPage(
      "/app/projects/new",
      grant(withContracts, ["finance-settings:read"]),
    );
    await fillGeneral();
    await fillCommercial();
    const recurring = screen.getByRole("checkbox", {
      name: "Cliente recorrente",
    });
    expect(recurring).not.toBeChecked();
    await userEvent.selectOptions(
      await screen.findByLabelText("Origem"),
      "recurring",
    );
    expect(recurring).toBeChecked();
    await openDetails();
    await userEvent.type(
      screen.getByLabelText("Início da vigência"),
      "2027-01-10",
    );
    await userEvent.type(
      screen.getByLabelText("Fim da vigência"),
      "2026-12-31",
    );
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
    // Qtde. meses orçado: de 1 a 120.
    const months = screen.getByLabelText("Qtde. meses orçado");
    await userEvent.type(months, "0");
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("Informe de 1 a 120 meses."),
    ).toBeInTheDocument();
    expect(mocks.createWithContract).not.toHaveBeenCalled();
    await userEvent.clear(months);
    await userEvent.type(months, "6");
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(mocks.createWithContract.mock.calls[0][0].contract).toMatchObject({
      starts_on: "2027-01-10",
      ends_on: "2027-06-30",
      commercial_origin_code: "recurring",
      recurring: true,
      budgeted_months: 6,
    });
  });
  it("comissão parceiro Sim registra a comissão na aba Comissões ao criar", async () => {
    renderPage(
      "/app/projects/new",
      grant(withContracts, [
        "commissions:read",
        "commissions:edit",
        "commission-partners:edit",
      ]),
    );
    await fillGeneral();
    await fillCommercial();
    expect(screen.queryByLabelText("Nome do parceiro")).toBeNull();
    await userEvent.selectOptions(
      screen.getByLabelText("Comissão parceiro"),
      "yes",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    expect(
      await screen.findByText("Informe o nome do parceiro."),
    ).toBeVisible();
    expect(mocks.createWithContract).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Nome do parceiro"), "Ana");
    await userEvent.type(
      screen.getByLabelText("Empresa do parceiro"),
      "Parceira",
    );
    await userEvent.type(screen.getByLabelText("% Comissão"), "5,00");
    await userEvent.click(
      screen.getByRole("button", { name: "Criar projeto" }),
    );
    await screen.findByRole("heading", { name: "Resumo do projeto" });
    expect(
      mocks.createWithContract.mock.calls[0][0].contract.partner_commission,
    ).toBe("yes");
    await waitFor(() =>
      expect(mocks.createCommission).toHaveBeenCalledWith({
        project_id: 10,
        partner_id: 31,
        contract_value: "48000.00",
        percent: "5.00",
      }),
    );
    expect(mocks.createPartner).toHaveBeenCalledWith({
      name: "Ana",
      company: "Parceira",
    });
  });
  it("na edição carrega o contrato nos mesmos campos e exige motivo para alterá-lo", async () => {
    mocks.contractsList.mockResolvedValue([contractFixture]);
    renderPage("/app/projects?edit=10", withContracts);
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    const segment = await within(drawer).findByLabelText("Segmento");
    expect(segment).toHaveValue("Saúde");
    expect(within(drawer).getByLabelText("Ano")).toHaveValue(2026);
    expect(within(drawer).getByLabelText("UF")).toHaveValue("MG");
    expect(within(drawer).getByLabelText("Local da vistoria")).toHaveValue(
      "Belo Horizonte/MG",
    );
    expect(within(drawer).getByLabelText("Empresa")).toHaveValue(
      "Empresa Alpha",
    );
    // Contrato ativo: data e valor originais só mudam por aditivo.
    expect(within(drawer).getByLabelText("Data do contrato")).toHaveAttribute(
      "readonly",
    );
    expect(
      within(drawer).getByLabelText("Valor do contrato (R$)"),
    ).toHaveAttribute("readonly");
    expect(within(drawer).queryByLabelText("Motivo da alteração")).toBeNull();
    await userEvent.clear(segment);
    await userEvent.type(segment, "Governo");
    const reason = await within(drawer).findByLabelText("Motivo da alteração");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    expect(
      await within(drawer).findByText(
        "Informe o motivo da alteração (mínimo 5 caracteres).",
      ),
    ).toBeVisible();
    expect(mocks.updateRegistration).not.toHaveBeenCalled();
    await userEvent.type(reason, "Segmento corrigido pelo cliente");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => expect(mocks.updateRegistration).toHaveBeenCalled());
    const [id, body] = mocks.updateRegistration.mock.calls[0];
    expect(id).toBe(10);
    expect(body.reason).toBe("Segmento corrigido pelo cliente");
    expect(body.contract).toMatchObject({
      id: 7,
      revision: 2,
      data: {
        segment: "Governo",
        contracted_on: "2026-12-01",
        original_value: "48000.00",
        year: 2026,
      },
    });
    expect(body).not.toHaveProperty("amendment");
    expect(body).not.toHaveProperty("units");
  });
  it("na edição registra o aditivo de 30 dias no contrato ativo", async () => {
    mocks.contractsList.mockResolvedValue([contractFixture]);
    renderPage(
      "/app/projects?edit=10",
      grant(withContracts, ["contracts:amend"]),
    );
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    await userEvent.type(
      await within(drawer).findByLabelText("Valor adicional (R$)"),
      "1.500,00",
    );
    await userEvent.type(
      within(drawer).getByLabelText("Data do lançamento do adicional"),
      "2026-12-10",
    );
    await userEvent.type(
      within(drawer).getByLabelText("Parcelas do adicional"),
      "2",
    );
    await userEvent.type(
      await within(drawer).findByLabelText("Motivo da alteração"),
      "Ampliação do escopo",
    );
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => expect(mocks.updateRegistration).toHaveBeenCalled());
    const body = mocks.updateRegistration.mock.calls[0][1];
    expect(body.amendment).toEqual({
      value_delta: "1500.00",
      dated_on: "2026-12-10",
      installments: 2,
    });
    expect(body.reason).toBe("Ampliação do escopo");
    // O aditivo vai para o contrato informado, mesmo sem outra alteração.
    expect(body.contract).toMatchObject({
      id: contractFixture.id,
      revision: 2,
    });
  });
  it("edita na janela lateral, limpa opcionais e não reenvia o que não mudou", async () => {
    mocks.get.mockResolvedValue({
      ...project,
      description: "Texto anterior",
      start_date: "2026-01-01",
      end_date: "2026-02-01",
      created_by_name: "Maria Cadastro",
    });
    renderPage("/app/projects?edit=10", withContracts);
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    await within(drawer).findByLabelText("Nome do projeto");
    expect(
      within(drawer).getByLabelText("Responsável pelo lançamento"),
    ).toHaveValue("Maria Cadastro");
    // Sem contrato: os dados comerciais ficam opcionais na edição.
    expect(within(drawer).getByLabelText("Ano")).toHaveValue(null);
    await userEvent.clear(
      within(drawer).getByLabelText("Início do inventário"),
    );
    await userEvent.clear(within(drawer).getByLabelText("Fim do inventário"));
    await userEvent.click(
      within(drawer).getByRole("button", { name: /Mais detalhes/ }),
    );
    await userEvent.clear(within(drawer).getByLabelText("Descrição"));
    await userEvent.type(
      within(drawer).getByLabelText("Observações de planejamento"),
      "Plano revisado",
    );
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => expect(mocks.updateRegistration).toHaveBeenCalled());
    const body = mocks.updateRegistration.mock.calls[0][1];
    expect(body.project).toMatchObject({
      description: null,
      start_date: null,
      end_date: null,
      planning_notes: "Plano revisado",
      expected_updated_at: project.updated_at,
    });
    for (const field of ["organization_id", "company_id", "status"])
      expect(body.project).not.toHaveProperty(field);
    for (const field of ["contract", "reason", "amendment", "units"])
      expect(body).not.toHaveProperty(field);
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Editar projeto" }),
      ).not.toBeInTheDocument(),
    );
  });
  it("na edição troca a quantidade de itens de um endereço já vinculado", async () => {
    mocks.companyUnits.mockResolvedValue({
      items: [unit(21, "Matriz", "MTZ")],
      page: 1,
      page_size: 100,
      total_items: 1,
      total_pages: 1,
    });
    mocks.projectUnits.mockResolvedValue({
      items: [
        {
          id: 1,
          organization_id: 1,
          project_id: 10,
          company_unit_id: 21,
          estimated_assets: 100,
          company_unit: unit(21, "Matriz", "MTZ"),
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    renderPage(
      "/app/projects?edit=10",
      grant(user, [
        "project-units:read",
        "project-units:assign",
        "company-units:read",
      ]),
    );
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    const quantity = await within(drawer).findByLabelText("Qtde de itens");
    expect(quantity).toHaveValue(100);
    // Remover vínculo existente exige project-units:remove.
    expect(
      within(drawer).getByRole("button", { name: "Remover unidade 1" }),
    ).toBeDisabled();
    await userEvent.clear(quantity);
    await userEvent.type(quantity, "250");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => expect(mocks.updateRegistration).toHaveBeenCalled());
    expect(mocks.updateRegistration.mock.calls[0][1].units).toEqual([
      { company_unit_id: 21, estimated_assets: 250 },
    ]);
  });
  it("sem permissão de contrato a edição não busca nem mostra dados comerciais", async () => {
    renderPage("/app/projects?edit=10");
    const drawer = await screen.findByRole("dialog", {
      name: "Editar projeto",
    });
    await within(drawer).findByLabelText("Nome do projeto");
    expect(within(drawer).queryByLabelText("Ano")).toBeNull();
    expect(within(drawer).queryByText("Aditivo — 30 dias")).toBeNull();
    expect(mocks.contractsList).not.toHaveBeenCalled();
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
    await openDetails();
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
    expect(screen.getByLabelText("Empresa")).toHaveValue("");
    expect(screen.getByLabelText("Responsável pelo projeto")).toHaveValue("");
    await screen.findByRole("option", { name: "Empresa Beta" });
    await userEvent.selectOptions(screen.getByLabelText("Empresa"), "4");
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
