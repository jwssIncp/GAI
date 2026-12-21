import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/http';
import { AuthContext, type AuthState } from '@/features/auth/AuthContext';
import { ProjectSummaryPage } from './ProjectSummaryPage';
import { ProjectLayout } from './ProjectLayout';
import type { CurrentUser, Project, ProjectSummary } from '@/types/api';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  dashboard: vi.fn(),
  projectFieldAgentsList: vi.fn(),
  projectFieldAgentsAssign: vi.fn(),
  projectFieldAgentsRemove: vi.fn(),
  companyGet: vi.fn(),
  organizationGet: vi.fn(),
  projectUnitsList: vi.fn(),
  contractsList: vi.fn(),
  history: vi.fn(),
  indicators: vi.fn(),
}));

vi.mock('@/features/contracts/contractsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/contracts/contractsApi')>();
  return { ...actual, contractsApi: { ...actual.contractsApi, list: mocks.contractsList } };
});
vi.mock('@/features/finance-settings/financeSettingsApi', () => ({
  financeSettingsApi: {
    overview: vi.fn().mockResolvedValue({ current: { values: { commercial_origins: [{ code: 'recorrente', label: 'Recorrente', commission_pct: '0' }] } } }),
  },
}));

vi.mock('@/api/endpoints', () => ({
  projectsApi: {
    get: mocks.get,
    dashboard: mocks.dashboard,
    history: mocks.history,
    registrationIndicators: mocks.indicators,
  },
  companiesApi: { get: mocks.companyGet },
  organizationsApi: { get: mocks.organizationGet },
  projectUnitsApi: { list: mocks.projectUnitsList, assign: vi.fn(), remove: vi.fn() },
  projectFieldAgentsApi: {
    list: mocks.projectFieldAgentsList,
    assign: mocks.projectFieldAgentsAssign,
    remove: mocks.projectFieldAgentsRemove,
  },
}));

const admin: CurrentUser = {
  id: 1,
  login: 'admin',
  email: 'admin@gai.local',
  status: 'ACTIVE',
  organization_id: 1,
  role_assignments: [{ assignment_id: 1, role_id: 1, role_key: 'ORG_ADMIN', role_name: 'Admin', role_type: 'SYSTEM', organization_id: 1, assigned_at: '2026-01-01T00:00:00.000Z' }],
};

const noPermissions: CurrentUser = {
  ...admin,
  role_assignments: [{ assignment_id: 2, role_id: 2, role_key: 'ORG_USER', role_name: 'User', role_type: 'SYSTEM', organization_id: 1, assigned_at: '2026-01-01T00:00:00.000Z' }],
};

const project: Project = {
  id: 10,
  organization_id: 1,
  company_id: 3,
  name: 'Projeto Alpha',
  description: 'Inventário da filial SP',
  status: 'active',
  start_date: '2026-01-01',
  end_date: null,
  finished_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
};

const summary: ProjectSummary = {
  project: { id: 10, name: 'Projeto Alpha', status: 'active', organization_id: 1, start_date: '2026-01-01', end_date: null, created_at: '2026-01-01T00:00:00.000Z' },
  inventory: { total_items: 120, evaluated_items: 80, pending_items: 40, divergent_items: 5, not_found_items: 2, duplicated_items: 1, removed_items: 0, inactive_items: 0, progress_percentage: 66.67 },
  images: { total_images: 240, uploaded_images: 238, pending_upload_images: 2, removed_images: 0 },
  accounting: { total_accounting_items: 118, matched_accounting_items: 90, divergent_accounting_items: 8, not_found_accounting_items: 3, ignored_accounting_items: 1 },
  pending_issues: { total_pending_issues: 12, open_pending_issues: 7, in_review_pending_issues: 2, resolved_pending_issues: 3, ignored_pending_issues: 0, cancelled_pending_issues: 0, critical_pending_issues: 1, high_pending_issues: 3, medium_pending_issues: 6, low_pending_issues: 2 },
  field_agents: { total_field_agents: 4, active_field_agents: 3, inactive_field_agents: 1, finished_field_agents: 0 },
  financial: { total_payments: 5, pending_payments: 2, approved_payments: 1, paid_payments: 2, cancelled_payments: 0, total_payment_amount: '1500.00', total_expenses: 3, pending_expenses: 1, approved_expenses: 1, paid_expenses: 1, rejected_expenses: 0, cancelled_expenses: 0, total_expense_amount: '320.00', financial_total_amount: '1820.00' },
  imports: { total_import_sessions: 4, open_import_sessions: 1, processing_import_sessions: 1, finished_import_sessions: 1, failed_import_sessions: 1, cancelled_import_sessions: 0, expired_import_sessions: 0 },
  exports: { total_export_jobs: 0, pending_export_jobs: 0, processing_export_jobs: 0, finished_export_jobs: 0, failed_export_jobs: 0, cancelled_export_jobs: 0, expired_export_jobs: 0 },
  recent_activity: { last_inventory_item_created_at: '2026-01-03T00:00:00.000Z', last_inventory_item_updated_at: '2026-01-04T00:00:00.000Z', last_import_finished_at: '2026-01-05T00:00:00.000Z', last_export_finished_at: null, last_pending_issue_created_at: '2026-01-06T00:00:00.000Z', last_payment_updated_at: '2026-01-07T00:00:00.000Z' },
};

function renderPage(user: CurrentUser = admin, entry = '/app/projects/10/summary') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const auth: AuthState = { user, accessToken: 'token', expiresAt: '2099-01-01T00:00:00.000Z', bootstrapping: false, login: vi.fn(), logout: vi.fn(), restore: vi.fn() };
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/app/projects/:projectId" element={<ProjectLayout />}>
              <Route path="summary" element={<ProjectSummaryPage />} />
              <Route path="inventory-items" element={<h1>Itens do projeto</h1>} />
              <Route path="inventory/sessions" element={<h1>Sessões do projeto</h1>} />
              <Route path="accounting-items" element={<h1>Base contábil</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

const contract = {
  id: 7,
  projectId: 10,
  revision: 2,
  data: {
    number: 'CT-2026-01',
    company_id: 3,
    year: 2026,
    state: 'MG',
    survey_location: 'Belo Horizonte/MG',
    partner_commission: 'no',
    contracted_on: '2026-12-01',
    starts_on: '2026-12-01',
    ends_on: '2027-06-30',
    original_value: '48000.00',
    current_value: '50000.00',
    currency: 'BRL',
    contracting_type: null,
    segment: 'Saúde',
    client_sector: 'public',
    commercial_origin: null,
    commercial_origin_code: 'recorrente',
    expenses_paid_by: 'client',
    tags_paid_by: null,
    payment_plan: null,
    recurring: true,
    services: ['Inventário', 'CPC 27'],
    estimated_assets: 1200,
    scope: null,
    commercial_terms: null,
    status: 'active',
    current_ends_on: '2027-06-30',
    current_scope: null,
    company_name: 'Empresa Alpha',
    company_state: 'MG',
  },
};

const indicatorsFixture = {
  addresses: { count: 2 },
  inventory: { located_items: 1320, completion_pct: '110.0', fair_value: '98765.40', valued_items: 900 },
  technicians: { expenses: '16000.00', pct: '32.00', pct_alert: true, alert_pct: '30.00' },
  expenses: { non_reimbursable: '1500.00', unclassified: 2 },
  budget: { settings_missing: false, inventory: '2775.00', expenses: null, daily_rate: '185.00', items_per_day: 80, expenses_pct: '20.00' },
};

function value(label: string) {
  const term = screen.getAllByText(label, { selector: 'dt' })[0];
  return term.nextElementSibling?.textContent;
}

describe('ProjectSummaryPage (dados cadastrais, padrão da aba Projetos do Netlify)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue({ ...project, company_name: 'Empresa Alpha', open_reason: 'field', end_date: '2027-01-31' });
    mocks.dashboard.mockResolvedValue(summary);
    mocks.history.mockResolvedValue({ items: [], page: 1, page_size: 20, total_items: 0, total_pages: 0 });
    mocks.contractsList.mockResolvedValue([contract]);
    mocks.indicators.mockResolvedValue(indicatorsFixture);
    mocks.projectFieldAgentsList.mockResolvedValue({ items: [], page: 1, page_size: 10, total_items: 0, total_pages: 0 });
    mocks.projectUnitsList.mockResolvedValue({
      items: [
        { id: 1, organization_id: 1, project_id: 10, company_unit_id: 5, company_unit_name: 'Matriz', estimated_assets: 700, created_at: '', updated_at: '' },
        { id: 2, organization_id: 1, project_id: 10, company_unit_id: 6, company_unit_name: 'Filial Sul', estimated_assets: 500, created_at: '', updated_at: '' },
      ],
    });
  });

  it('mostra os campos do cadastro na ordem do Netlify, sem indicadores operacionais', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Projeto Alpha' })).toBeInTheDocument();
    await waitFor(() => expect(value('Segmento')).toBe('Saúde'));
    const section = screen.getByRole('region', { name: 'Projeto' });
    const labels = within(section).getAllByText(/./, { selector: 'dt' }).map((node) => node.textContent);
    expect(labels).toEqual([
      'Motivo (se em aberto)', 'Empresa', 'Segmento', 'UF', 'Ano', 'Data do contrato', 'Valor do contrato',
      'Qtde de itens no contrato', 'Custo por placa',
      'Despesas por conta de', 'Cliente recorrente', 'Tipo', 'Origem', 'Local da vistoria',
    ]);
    expect(value('Motivo (se em aberto)')).toBe('Campo');
    expect(value('Empresa')).toBe('Empresa Alpha');
    expect(value('UF')).toBe('MG');
    expect(value('Ano')).toBe('2026');
    expect(value('Data do contrato')).toBe('01/12/2026');
    expect(value('Valor do contrato')).toMatch(/50\.000,00/);
    expect(screen.getByText(/Contrato R\$\s*48\.000,00 \+ adicional R\$\s*2\.000,00/)).toBeInTheDocument();
    expect(value('Qtde de itens no contrato')).toBe('1.200');
    expect(value('Conclusão')).toBe('—');
    expect(value('Fim do inventário')).toBe('31/01/2027');
    expect(value('Custo por placa')).toMatch(/41,67/);
    expect(value('Cliente recorrente')).toBe('Sim');
    expect(value('Tipo')).toBe('Público');
    expect(await screen.findByText('Recorrente', { selector: 'dd' })).toBeInTheDocument();
    expect(value('Local da vistoria')).toBe('Belo Horizonte/MG');
    const services = screen.getByRole('list', { name: 'Serviços e conformidade' });
    const items = within(services).getAllByRole('listitem').map((item) => item.textContent);
    expect(items.filter((text) => text?.startsWith('Contratado:'))).toEqual(['Contratado: Inventário', 'Contratado: CPC 27']);
    expect(items.filter((text) => text?.startsWith('Não contratado:'))).toHaveLength(4);
    // Endereços com a quantidade de cada unidade.
    expect(await screen.findByRole('heading', { name: 'Endereços' })).toBeInTheDocument();
    expect(screen.getByText('2 endereço(s) · 1.200 itens')).toBeInTheDocument();
    expect(screen.getByText('Qtde de itens: 700')).toBeInTheDocument();
    // O que poluía a tela saiu: indicadores, alertas, atalhos, atividade e configurações.
    for (const gone of ['Total de itens', 'Pulso do projeto', 'Ações rápidas', 'Resumo por módulo', 'Atividades recentes', 'Configurações operacionais', 'Alertas operacionais']) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Editar projeto' })).toHaveAttribute('href', expect.stringContaining('/app/projects?edit=10'));
  });

  it('Execução e Custos e orçado trazem as colunas calculadas do Netlify', async () => {
    mocks.get.mockResolvedValue({ ...project, company_name: 'Empresa Alpha', status: 'finished', start_date: '2026-01-01', end_date: '2026-01-31', finished_at: '2026-06-15T15:00:00.000Z' });
    mocks.contractsList.mockResolvedValue([{ ...contract, data: { ...contract.data, contracted_on: '2025-12-01', budgeted_months: 4 } }]);
    renderPage();
    const execution = await screen.findByRole('region', { name: 'Execução' });
    await waitFor(() => expect(value('Qtde de endereços')).toBe('2'));
    expect(within(execution).getAllByText(/./, { selector: 'dt' }).map((node) => node.textContent)).toEqual([
      'Qtde de endereços', 'Qtde de itens localizados', '% concluído', 'Conclusão', 'Início do inventário', 'Fim do inventário',
      'Dias em campo', 'Tempo conclusão/contrato (meses)', 'Tempo conclusão/início do inventário (meses)',
    ]);
    expect(value('Qtde de itens localizados')).toBe('1.320');
    expect(value('% concluído')).toBe('110,0%');
    expect(screen.getByText('Itens localizados acima da quantidade do contrato.')).toBeInTheDocument();
    expect(value('Conclusão')).toBe('15/06/2026');
    expect(value('Dias em campo')).toBe('31');
    // 196 dias ÷ 30,4375 = 6,4 meses; 165 dias = 5,4 meses.
    await waitFor(() => expect(value('Tempo conclusão/contrato (meses)')).toBe('6,4'));
    expect(value('Tempo conclusão/início do inventário (meses)')).toBe('5,4');
    const costs = screen.getByRole('region', { name: 'Custos e orçado' });
    expect(within(costs).getAllByText(/./, { selector: 'dt' }).map((node) => node.textContent)).toEqual([
      'Despesas com técnicos', '% despesas com técnicos', 'Despesas não reembolsáveis', 'Valor justo',
      'Orçado inventariante', 'Orçado despesas', 'Qtde. meses orçado',
    ]);
    expect(value('Despesas com técnicos')).toMatch(/16\.000,00/);
    expect(value('% despesas com técnicos')).toBe('32,0%');
    expect(screen.getByText('Acima do limite de 30,0% dos parâmetros.')).toBeInTheDocument();
    expect(screen.getByText('2 despesa(s) sem tipo não entram.')).toBeInTheDocument();
    expect(value('Valor justo')).toMatch(/98\.765,40/);
    expect(value('Orçado inventariante')).toMatch(/2\.775,00/);
    expect(screen.getByText(/Itens do contrato ÷ 80 por dia × R\$\s*185,00/)).toBeInTheDocument();
    expect(value('Orçado despesas')).toBe('—');
    expect(screen.getByText('Só quando as despesas são da empresa.')).toBeInTheDocument();
    expect(value('Qtde. meses orçado')).toBe('4');
  });

  it('sem permissão nos módulos, os indicadores deles não aparecem (a API manda nulo)', async () => {
    mocks.indicators.mockResolvedValue({ addresses: null, inventory: null, technicians: null, expenses: null, budget: null });
    renderPage(noPermissions);
    const execution = await screen.findByRole('region', { name: 'Execução' });
    expect(within(execution).getAllByText(/./, { selector: 'dt' }).map((node) => node.textContent)).toEqual([
      'Conclusão', 'Início do inventário', 'Fim do inventário', 'Dias em campo', 'Tempo conclusão/início do inventário (meses)',
    ]);
    expect(screen.queryByRole('region', { name: 'Custos e orçado' })).not.toBeInTheDocument();
  });

  it('campos só do GAI ficam em "Mais detalhes", recolhidos', async () => {
    renderPage();
    const more = (await screen.findByText('Mais detalhes')).closest('details')!;
    expect(more).not.toHaveAttribute('open');
    expect(within(more).getByText('Responsável pelo projeto')).toBeInTheDocument();
    expect(within(more).getByText('Inventário da filial SP')).toBeInTheDocument();
    await waitFor(() => expect(within(more).getByText('CT-2026-01')).toBeInTheDocument());
  });

  it('o histórico do cadastro só é buscado quando aberto', async () => {
    renderPage();
    const summaryLine = await screen.findByText('Histórico do cadastro');
    expect(mocks.history).not.toHaveBeenCalled();
    await userEvent.click(summaryLine);
    await waitFor(() => expect(mocks.history).toHaveBeenCalledWith(10, 1));
    expect(await screen.findByText('Nenhuma alteração registrada.')).toBeInTheDocument();
  });

  it('sem permissão de contratos, não busca nem mostra os dados comerciais', async () => {
    renderPage(noPermissions);
    expect(await screen.findByRole('heading', { name: 'Projeto Alpha' })).toBeInTheDocument();
    expect(value('Empresa')).toBe('Empresa Alpha');
    expect(screen.queryByText('Segmento', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByText('Valor do contrato', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Serviços e conformidade' })).not.toBeInTheDocument();
    expect(mocks.contractsList).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Endereços' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar projeto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Módulos do projeto' })).not.toBeInTheDocument();
  });

  it('projeto sem contrato avisa onde preencher os dados comerciais', async () => {
    mocks.contractsList.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Projeto sem contrato cadastrado/)).toBeInTheDocument();
    expect(value('Segmento')).toBe('—');
  });

  it('Contratos, Remuneração e Financeiro ficam como atalhos, com o alerta de aprovação pendente', async () => {
    renderPage();
    const modules = await screen.findByRole('navigation', { name: 'Módulos do projeto' });
    expect(within(modules).getByRole('link', { name: 'Contratos' })).toHaveAttribute('href', '/app/projects/10/contracts');
    const remuneration = await within(modules).findByRole('link', { name: /Remuneração/ });
    expect(remuneration).toHaveAttribute('href', '/app/projects/10/finance/remuneration');
    await waitFor(() => expect(remuneration).toHaveAttribute('title', 'Atenção: 2 diárias aguardando sua aprovação'));
    expect(within(modules).getByRole('link', { name: /Financeiro/ })).toHaveAttribute('title', 'Atenção: 1 despesa aguardando sua aprovação');
    const nav = screen.getByRole('navigation', { name: 'Abas do projeto' });
    expect(within(nav).getByRole('link', { name: 'Resumo' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).queryByRole('link', { name: 'Remuneração' })).not.toBeInTheDocument();
  });

  it('projeto finalizado: mostra a conclusão, sem motivo em aberto nem edição', async () => {
    mocks.get.mockResolvedValue({ ...project, status: 'finished', finished_at: '2026-12-15T12:00:00.000Z' });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Projeto Alpha' })).toBeInTheDocument();
    expect(screen.queryByText('Motivo (se em aberto)', { selector: 'dt' })).not.toBeInTheDocument();
    expect(value('Conclusão')).toBe('15/12/2026');
    expect(screen.queryByRole('link', { name: 'Editar projeto' })).not.toBeInTheDocument();
  });

  it('a aba Equipe de campo (#inventariantes) mostra só os inventariantes', async () => {
    renderPage(admin, '/app/projects/10/summary#inventariantes');
    expect(await screen.findByText('Inventariantes vinculados a este projeto.')).toBeInTheDocument();
    await waitFor(() => expect(mocks.projectFieldAgentsList).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Projeto' })).not.toBeInTheDocument();
    expect(screen.queryByText('Mais detalhes')).not.toBeInTheDocument();
  });

  it('renderiza carregamento, erro e projeto não encontrado', async () => {
    mocks.get.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderPage();
    expect(screen.getByText('Carregando projeto')).toBeInTheDocument();
    unmount();
    mocks.get.mockRejectedValue(new Error('Falha no projeto'));
    const second = renderPage();
    expect(await screen.findByText('Falha no projeto')).toBeInTheDocument();
    second.unmount();
    mocks.get.mockRejectedValue(new ApiError(404, { code: 'PROJECT_NOT_FOUND', message: 'Projeto não encontrado.' }));
    renderPage();
    expect(await screen.findByText('Projeto não encontrado')).toBeInTheDocument();
  });
});
