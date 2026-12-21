import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthState } from '@/features/auth/AuthContext';
import type { CurrentUser } from '@/types/api';
import { KickoffOverviewPage } from './KickoffOverviewPage';
import { preparationApi } from './preparationQueries';
import type { PreparationOverviewItem } from './preparationTypes';

const item = (overrides: Partial<PreparationOverviewItem>): PreparationOverviewItem => ({
  id: 1,
  project_id: 10,
  project_name: 'Projeto Alfa',
  project_status: 'active',
  project_operational: true,
  kind: 'kickoff',
  title: 'Cliente Alfa',
  status: 'in_progress',
  revision: 3,
  scheduled_date: '2026-12-01',
  created_at: '2026-11-30T10:00:00Z',
  approved_at: null,
  progress: { realized: 4, total: 40, realized_percent: 10 },
  ...overrides,
});

function renderPage(keys = ['read', 'approve'], entry = '/app/projects/kickoff') {
  const user: CurrentUser = {
    id: 2,
    login: 'ana',
    email: 'ana@example.test',
    status: 'ACTIVE',
    organization_id: 1,
    permissions: keys.map((key) => ({ key: `project-preparation:${key}`, scope: 'ORGANIZATION' })),
    role_assignments: [],
  };
  const auth: AuthState = {
    user,
    accessToken: 'synthetic',
    expiresAt: '2099-01-01',
    bootstrapping: false,
    login: vi.fn(),
    logout: vi.fn(),
    restore: vi.fn(),
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/app/projects/kickoff" element={<KickoffOverviewPage />} />
            <Route path="/app/projects/:projectId/preparation/kickoff" element={<p>tela do kick-off</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('KickoffOverviewPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('lista os kick-offs de todos os projetos com progresso, situação e Concluir/Reabrir na linha', async () => {
    const overview = vi.spyOn(preparationApi, 'overview').mockResolvedValue({
      items: [
        item({}),
        item({ id: 2, project_id: 11, project_name: 'Projeto Beta', title: 'Cliente Beta', status: 'approved' }),
        item({ id: 3, title: 'Cliente Gama', project_operational: false }),
      ],
      page: 1,
      page_size: 20,
      total: 3,
      total_pages: 1,
    });
    renderPage();
    const table = await screen.findByRole('table', { name: 'Kick-offs' });
    expect(within(table).getByText('Projeto Beta')).toBeInTheDocument();
    expect(within(table).getAllByText('4 de 40 (10%)')).toHaveLength(3);
    expect(within(table).getByRole('button', { name: 'Concluir Cliente Alfa' })).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Reabrir Cliente Beta' })).toBeInTheDocument();
    // Projeto encerrado: sem ações.
    expect(within(table).queryByRole('button', { name: 'Concluir Cliente Gama' })).toBeNull();
    expect(overview).toHaveBeenCalledWith(expect.objectContaining({ kind: 'kickoff', page: 1 }));
  });

  it('busca e filtro de situação vão ao servidor; o ⚠ chega com "Em andamento"', async () => {
    const overview = vi
      .spyOn(preparationApi, 'overview')
      .mockResolvedValue({ items: [item({})], page: 1, page_size: 20, total: 1, total_pages: 1 });
    renderPage(['read'], '/app/projects/kickoff?situacao=open');
    await screen.findByRole('table', { name: 'Kick-offs' });
    expect(overview).toHaveBeenCalledWith(expect.objectContaining({ status: 'open' }));
    expect(screen.getByRole('combobox', { name: 'Situação' })).toHaveValue('open');
    // Sem permissão de concluir: sem botões na linha.
    expect(screen.queryByRole('button', { name: 'Concluir Cliente Alfa' })).toBeNull();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar cliente ou projeto' }), 'sao');
    await waitFor(() => expect(overview).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'sao' })));
  });

  it('clicar no cliente abre o kick-off no projeto e lembra o projeto', async () => {
    vi.spyOn(preparationApi, 'overview').mockResolvedValue({
      items: [item({})],
      page: 1,
      page_size: 20,
      total: 1,
      total_pages: 1,
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Cliente Alfa' }));
    expect(await screen.findByText('tela do kick-off')).toBeInTheDocument();
    expect(window.localStorage.getItem('gai.projects.current')).toBe('10');
  });

  it('sem "Abrir por projeto"; os modelos da organização abrem pela aba Kick-off', async () => {
    vi.spyOn(preparationApi, 'overview').mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0, total_pages: 0 });
    vi.spyOn(preparationApi, 'templates').mockResolvedValue({ items: [] });
    const createTemplate = vi.spyOn(preparationApi, 'createTemplate').mockResolvedValue(undefined as never);
    const ui = userEvent.setup();
    renderPage(['read', 'edit']);
    expect(await screen.findByText('O kick-off é criado ao ativar o projeto.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir por projeto' })).toBeNull();
    await ui.click(screen.getByRole('button', { name: 'Modelos da organização' }));
    await ui.click(await screen.findByRole('button', { name: 'Novo modelo de referência' }));
    const dialog = screen.getByRole('dialog', { name: 'Criar modelo' });
    await ui.click(within(dialog).getByRole('button', { name: 'Salvar modelo' }));
    await waitFor(() =>
      expect(createTemplate).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          kind: 'kickoff',
          questions: expect.arrayContaining([expect.objectContaining({ id: 'label-sequence', type: 'sequence' })]),
        }),
      ),
    );
  });
});
