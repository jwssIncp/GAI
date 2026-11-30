import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthState } from '@/features/auth/AuthContext';
import { CatalogAssetsPage } from './CatalogAssetsPage';
import type { CatalogAsset, CurrentUser } from '@/types/api';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn(), reactivate: vi.fn() }));
vi.mock('@/api/endpoints', () => ({ catalogAssetsApi: mocks }));

const admin: CurrentUser = {
  id: 1,
  login: 'org.admin',
  email: 'admin@gai.local',
  status: 'ACTIVE',
  organization_id: 1,
  role_assignments: [{ assignment_id: 1, role_id: 1, role_key: 'PLATFORM_ADMIN', role_name: 'Platform', role_type: 'SYSTEM', organization_id: null, assigned_at: '2026-01-01T00:00:00.000Z' }],
};

const asset: CatalogAsset = { id: 3, organization_id: 1, description: 'Cadeira giratória', description_normalized: 'cadeira giratoria', category: 'Móveis', status: 'active', created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z' };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const auth: AuthState = { user: admin, accessToken: 'token', expiresAt: '2099-01-01T00:00:00.000Z', bootstrapping: false, login: vi.fn(), logout: vi.fn(), restore: vi.fn() };
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter><CatalogAssetsPage /></MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('CatalogAssetsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ items: [asset], page: 1, page_size: 20, total_items: 1, total_pages: 1 });
    mocks.create.mockResolvedValue(asset);
  });

  it('lista os bens ativos e cadastra um novo na organização do usuário', async () => {
    renderPage();
    expect(await screen.findByText('Cadeira giratória')).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ status: 'active', page: 1 }));
    await userEvent.click(screen.getByRole('button', { name: 'Novo bem' }));
    await userEvent.type(screen.getByLabelText('Descrição'), 'Mesa de reunião');
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar bem' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ organization_id: 1, description: 'Mesa de reunião', category: null }));
  });
});
