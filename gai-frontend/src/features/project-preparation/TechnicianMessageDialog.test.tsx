import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TechnicianMessageDialog } from './TechnicianMessageDialog';
import { preparationApi } from './preparationQueries';
import type { TechnicianMessage } from './preparationTypes';

const message = (overrides: Partial<TechnicianMessage> = {}): TechnicianMessage => ({
  original: '*DESCRIÇÃO DO GRUPO*',
  text: '*DESCRIÇÃO DO GRUPO*',
  edited: false,
  stale: false,
  revision: 3,
  version: 0,
  updated_by_name: null,
  updated_at: null,
  missing_settings: [],
  ...overrides,
});

function renderDialog(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TechnicianMessageDialog projectId={10} instance={20} canEdit={canEdit} channel="group-message" onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('TechnicianMessageDialog (mensagem do grupo)', () => {
  it('gera pelo canal do grupo e salva a edição sozinha, com a versão e a revisão lidas', async () => {
    const get = vi.spyOn(preparationApi, 'message').mockResolvedValue(message());
    const save = vi
      .spyOn(preparationApi, 'saveMessage')
      .mockResolvedValue(message({ text: '*DESCRIÇÃO DO GRUPO* editada', edited: true, version: 1 }));
    renderDialog();
    expect(await screen.findByRole('dialog', { name: 'Mensagem do grupo' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(10, 20, 'group-message');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Texto da mensagem' }), ' editada');
    await waitFor(
      () =>
        expect(save).toHaveBeenCalledWith(10, 20, 'group-message', {
          version: 0,
          source_revision: 3,
          text: '*DESCRIÇÃO DO GRUPO* editada',
        }),
      { timeout: 3000 },
    );
    expect(await screen.findByText('Edição salva.')).toBeInTheDocument();
  });

  it('sem permissão de edição, o texto fica só para leitura', async () => {
    vi.spyOn(preparationApi, 'message').mockResolvedValue(message());
    renderDialog(false);
    expect(await screen.findByRole('textbox', { name: 'Texto da mensagem' })).toHaveAttribute('readonly');
  });
});
