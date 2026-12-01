import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BulkEditDrawer } from './BulkEditDrawer';

const mocks = vi.hoisted(() => ({ bulkUpdate: vi.fn(), columnValues: vi.fn() }));
vi.mock('@/api/endpoints', () => ({ inventoryItemsApi: mocks }));

function renderDrawer(onOpenChange = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BulkEditDrawer projectId={10} open onOpenChange={onOpenChange} filters={{ unit_text: 'Matriz', search: undefined }} filtered />
    </QueryClientProvider>,
  );
  return onOpenChange;
}

describe('BulkEditDrawer', () => {
  beforeEach(() => vi.clearAllMocks());

  it('mostra a prévia e confirma com a contagem da prévia', async () => {
    mocks.bulkUpdate.mockResolvedValueOnce({ affected: 3, updated: 0, preview: true }).mockResolvedValueOnce({ affected: 3, updated: 3, preview: false });
    const onOpenChange = renderDrawer();
    expect(screen.getByRole('button', { name: 'Confirmar alteração' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Campo' }), 'location_text');
    await userEvent.type(screen.getByRole('textbox', { name: 'Novo valor' }), 'Sala 9');
    await userEvent.click(screen.getByRole('button', { name: 'Ver prévia' }));
    expect(await screen.findByRole('status')).toHaveTextContent('3 itens serão alterados');
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(10, { selection: { kind: 'filters', filters: { unit_text: 'Matriz', search: undefined } }, field: 'location_text', value: 'Sala 9', preview: true });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(10, expect.objectContaining({ preview: false, expected_count: 3 })));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('renomear valor filtra só pelo valor atual escolhido', async () => {
    mocks.columnValues.mockResolvedValue({ column: 'unit_text', truncated: false, values: [{ value: 'Sede antiga', label: 'Sede antiga', count: 4 }] });
    mocks.bulkUpdate.mockResolvedValue({ affected: 4, updated: 0, preview: true });
    renderDrawer();
    await userEvent.click(screen.getByRole('radio', { name: 'Renomear valor' }));
    const current = screen.getByRole('combobox', { name: 'Filtrar por unidade' });
    await userEvent.click(current);
    await screen.findByRole('option', { name: 'Sede antiga (4)' });
    await userEvent.selectOptions(current, 'Sede antiga');
    await userEvent.type(screen.getByRole('textbox', { name: 'Novo valor' }), 'Sede nova');
    await userEvent.click(screen.getByRole('button', { name: 'Ver prévia' }));
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenLastCalledWith(10, { selection: { kind: 'filters', filters: { unit_text: 'Sede antiga' } }, field: 'unit_text', value: 'Sede nova', preview: true }));
  });
});
