import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/http';
import { InventorySchedulePage } from './InventorySchedulePage';
import type { ScheduleRow, ScheduleView } from './scheduleApi';
import { parseDate, parseQuantity } from './scheduleFormat';
import { moveRow, orderIds, pastedLines } from './scheduleUndo';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  updateRow: vi.fn(),
  addRows: vi.fn(),
  deleteRow: vi.fn(),
  bulk: vi.fn(),
  restoreSuggestion: vi.fn(),
  reorder: vi.fn(),
  history: vi.fn(),
}));
vi.mock('./scheduleApi', async (original) => ({ ...(await original<typeof import('./scheduleApi')>()), scheduleApi: api }));

const row = (id: number, patch: Partial<ScheduleRow> = {}): ScheduleRow => ({
  id,
  code: id,
  position: id,
  client_code: null,
  company: 'Cliente Teste',
  address: `Rua ${id}, 10`,
  state: 'SP',
  city: 'São Paulo',
  expected_quantity: 100,
  found_quantity: null,
  start_date: null,
  end_date: null,
  contact: 'Maria',
  phone: null,
  technician: null,
  status: 'waiting',
  source_unit_id: id,
  revision: 1,
  updated_at: '2026-12-14T10:00:00.000Z',
  ...patch,
});
const view = (patch: Partial<ScheduleView> = {}): ScheduleView => ({
  project_id: 10,
  revision: 3,
  updated_at: '2026-12-14T10:00:00.000Z',
  can_edit: true,
  rows: [row(1), row(2, { city: 'Campo Grande', state: 'MS', status: 'completed' })],
  ...patch,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/app/projects/10/inventory-schedule']}>
        <Routes>
          <Route path="/app/projects/:projectId/inventory-schedule" element={<InventorySchedulePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const table = () => screen.findByRole('table', { name: 'Cronograma do inventário' });

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  window.localStorage.clear();
});

describe('InventorySchedulePage', () => {
  it('mostra as linhas com a situação, busca sem acento e filtra por situação', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    const grid = await table();
    expect(within(grid).getAllByRole('row')).toHaveLength(3);
    expect(within(grid).getByText('Concluído')).toBeInTheDocument();
    expect(screen.getByText('2 de 2 linhas')).toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText('Buscar em qualquer coluna…'), 'sao paulo');
    expect(within(grid).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('1 de 2 linhas')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por situação'), 'completed');
    expect(within(grid).getByDisplayValue('Campo Grande')).toBeInTheDocument();
    expect(within(grid).queryByDisplayValue('São Paulo')).not.toBeInTheDocument();
  });

  it('pede "De/Para" antes de gravar a célula e volta ao valor gravado se cancelar', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow.mockResolvedValue(row(1, { city: 'Campinas', revision: 2 }));
    renderPage();
    await table();
    const city = screen.getByLabelText('Cidade, linha 1');
    await userEvent.clear(city);
    await userEvent.type(city, 'Santos{Enter}');
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Confirmar alteração?');
    expect(dialog).toHaveTextContent('De: “São Paulo”');
    expect(dialog).toHaveTextContent('Para: “Santos”');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.getByLabelText('Cidade, linha 1')).toHaveValue('São Paulo'));
    expect(api.updateRow).not.toHaveBeenCalled();

    const again = screen.getByLabelText('Cidade, linha 1');
    await userEvent.clear(again);
    await userEvent.type(again, 'Campinas{Enter}');
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.updateRow).toHaveBeenCalledWith(10, expect.objectContaining({ id: 1, revision: 1 }), { city: 'Campinas' }));
    await waitFor(() => expect(screen.getByLabelText('Cidade, linha 1')).toHaveValue('Campinas'));
  });

  it('converte data e quantidade e recusa quantidade que não é número inteiro', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow.mockResolvedValue(row(1, { start_date: '2026-12-20', revision: 2 }));
    renderPage();
    await table();
    const found = screen.getByLabelText('Quantidade encontrada, linha 1');
    await userEvent.type(found, '12,5{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent('Quantidade encontrada: informe um número inteiro.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Data início, linha 1'), '20/12/2026{Enter}');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.updateRow).toHaveBeenCalledWith(10, expect.anything(), { start_date: '2026-12-20' }));
  });

  it('Esc pede para limpar a célula', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow.mockResolvedValue(row(1, { contact: null, revision: 2 }));
    renderPage();
    await table();
    await userEvent.click(screen.getByLabelText('Contato, linha 1'));
    await userEvent.keyboard('{Escape}');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Confirmar limpeza da célula?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Limpar' }));
    await waitFor(() => expect(api.updateRow).toHaveBeenCalledWith(10, expect.anything(), { contact: null }));
  });

  it('marca a situação das linhas selecionadas com confirmação', async () => {
    api.get.mockResolvedValue(view());
    api.bulk.mockResolvedValue({ rows: [row(1, { status: 'in_progress', revision: 2 })] });
    renderPage();
    await table();
    await userEvent.click(screen.getByLabelText('Selecionar linha 1'));
    const bar = screen.getByRole('toolbar', { name: 'Ações nas linhas selecionadas' });
    expect(bar).toHaveTextContent('1 linha selecionada');
    await userEvent.click(within(bar).getByRole('button', { name: 'Em andamento' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Alterar o status das linhas selecionadas?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Alterar' }));
    await waitFor(() => expect(api.bulk).toHaveBeenCalledWith(10, 'status', [expect.objectContaining({ id: 1, revision: 1 })], 'in_progress'));
    expect(await screen.findAllByText('Em andamento')).not.toHaveLength(0);
  });

  it('linha alterada por outro usuário: avisa e recarrega', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow.mockRejectedValue(new ApiError(409, { message: 'Esta linha foi alterada por outro usuário. Recarregue.' }));
    renderPage();
    await table();
    const city = screen.getByLabelText('Cidade, linha 1');
    await userEvent.clear(city);
    await userEvent.type(city, 'Santos{Enter}');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Esta linha foi alterada por outro usuário. Recarregue.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('adiciona e remove linhas, e restaura a sugestão com confirmação', async () => {
    api.get.mockResolvedValue(view());
    api.addRows.mockResolvedValue({ revision: 4, rows: [row(3, { company: null, address: null, city: null, state: null, expected_quantity: null })] });
    api.deleteRow.mockResolvedValue({ revision: 5 });
    api.restoreSuggestion.mockResolvedValue(view({ revision: 6, rows: [row(1)] }));
    renderPage();
    const grid = await table();
    await userEvent.click(screen.getByRole('button', { name: '+ Adicionar linha' }));
    await waitFor(() => expect(within(grid).getAllByRole('row')).toHaveLength(4));
    expect(api.addRows).toHaveBeenCalledWith(10, [{}]);

    await userEvent.click(screen.getByRole('button', { name: 'Remover linha 2' }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Remover esta linha do cronograma?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(api.deleteRow).toHaveBeenCalledWith(10, expect.objectContaining({ id: 2, revision: 1 })));

    await userEvent.click(screen.getByRole('button', { name: 'Restaurar sugestão' }));
    dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('linhas atuais serão apagadas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restaurar sugestão' }));
    await waitFor(() => expect(api.restoreSuggestion).toHaveBeenCalledWith(10, expect.any(Number)));
  });

  it('sem permissão de edição: só consulta', async () => {
    api.get.mockResolvedValue(view({ can_edit: false }));
    renderPage();
    const grid = await table();
    expect(within(grid).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(grid).getByText('São Paulo')).toBeInTheDocument();
    expect(screen.getByText('Cronograma só para consulta.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Adicionar linha' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restaurar sugestão' })).not.toBeInTheDocument();
  });

  it('sem endereços no kick-off mostra a mensagem do Netlify', async () => {
    api.get.mockResolvedValue(view({ revision: 0, rows: [] }));
    renderPage();
    expect(await screen.findByText('Nenhum endereço cadastrado no Kick-off deste projeto.')).toBeInTheDocument();
  });
});

describe('InventorySchedulePage — C4', () => {
  it('desfaz e refaz a alteração de uma célula (botões e Ctrl+Z)', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow
      .mockResolvedValueOnce(row(1, { city: 'Campinas', revision: 2 }))
      .mockResolvedValueOnce(row(1, { city: 'São Paulo', revision: 3 }))
      .mockResolvedValueOnce(row(1, { city: 'Campinas', revision: 4 }))
      .mockResolvedValueOnce(row(1, { city: 'São Paulo', revision: 5 }));
    renderPage();
    await table();
    const city = screen.getByLabelText('Cidade, linha 1');
    await userEvent.clear(city);
    await userEvent.type(city, 'Campinas{Enter}');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Desfazer/ })).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: /Desfazer/ }));
    await waitFor(() => expect(api.updateRow).toHaveBeenLastCalledWith(10, expect.objectContaining({ id: 1, revision: 2 }), { city: 'São Paulo' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Desfeito: Cidade da linha 1.');

    await userEvent.click(screen.getByRole('button', { name: /Refazer/ }));
    await waitFor(() => expect(api.updateRow).toHaveBeenLastCalledWith(10, expect.anything(), { city: 'Campinas' }));

    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(api.updateRow).toHaveBeenCalledTimes(4));
    expect(api.updateRow).toHaveBeenLastCalledWith(10, expect.anything(), { city: 'São Paulo' });
  });

  it('cola em série na mesma coluna e cria as linhas que faltam', async () => {
    api.get.mockResolvedValue(view());
    api.updateRow.mockImplementation((_p: number, ref: { id: number }, values: object) => Promise.resolve(row(ref.id, { ...values, revision: 2 })));
    api.addRows.mockResolvedValue({ revision: 4, rows: [row(3, { city: 'Sorocaba' })] });
    renderPage();
    await table();
    await userEvent.click(screen.getByLabelText('Cidade, linha 1'));
    await userEvent.paste('Santos\r\nCampinas\r\nSorocaba\r\n');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Colar em série?');
    expect(dialog).toHaveTextContent('3 valores na coluna Cidade, a partir da linha 1.');
    expect(dialog).toHaveTextContent('2 linhas são alteradas.');
    expect(dialog).toHaveTextContent('1 linha nova é criada no fim.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Colar' }));
    await waitFor(() => expect(api.addRows).toHaveBeenCalledWith(10, [{ values: { city: 'Sorocaba' } }]));
    expect(api.updateRow).toHaveBeenCalledWith(10, expect.objectContaining({ id: 1 }), { city: 'Santos' });
    expect(api.updateRow).toHaveBeenCalledWith(10, expect.objectContaining({ id: 2 }), { city: 'Campinas' });
  });

  it('recusa colar várias colunas e valores inválidos', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    await table();
    await userEvent.click(screen.getByLabelText('Quantidade prevista, linha 1'));
    await userEvent.paste('10\tSP\n20\tMS');
    expect(await screen.findByRole('status')).toHaveTextContent('Cole uma coluna de cada vez');
    await userEvent.click(screen.getByLabelText('Quantidade prevista, linha 1'));
    await userEvent.paste('10\nabc');
    expect(await screen.findByRole('status')).toHaveTextContent('Linha 2 do texto colado: Quantidade prevista: informe um número inteiro.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('desfazer uma remoção devolve a linha com o mesmo código e posição', async () => {
    api.get.mockResolvedValue(view());
    api.deleteRow.mockResolvedValue({ revision: 4 });
    api.addRows.mockResolvedValue({ revision: 5, rows: [row(9, { code: 2, position: 2 })] });
    renderPage();
    await table();
    await userEvent.click(screen.getByRole('button', { name: 'Remover linha 2' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(api.deleteRow).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('button', { name: /Desfazer/ }));
    await waitFor(() =>
      expect(api.addRows).toHaveBeenCalledWith(10, [{ code: 2, values: expect.objectContaining({ city: 'Campo Grande', status: 'completed' }) }], 1),
    );
  });

  it('arrasta uma linha pelo código e grava a nova ordem', async () => {
    api.get.mockResolvedValue(view());
    api.reorder.mockResolvedValue(view({ revision: 4, rows: [row(2, { position: 1 }), row(1, { position: 2 })] }));
    renderPage();
    await table();
    const handle = screen.getByLabelText('Linha 2: arraste para mudar a ordem');
    const target = screen.getByLabelText('Linha 1: arraste para mudar a ordem').closest('tr')!;
    fireEvent.dragStart(handle, { dataTransfer: { setData: vi.fn(), effectAllowed: '' } });
    fireEvent.dragOver(target, { clientY: -1 });
    fireEvent.drop(target, { clientY: -1 });
    await waitFor(() => expect(api.reorder).toHaveBeenCalledWith(10, 3, [2, 1]));
  });

  it('mostra o histórico em português', async () => {
    api.get.mockResolvedValue(view());
    api.history.mockResolvedValue({
      items: [
        { id: 2, operation: 'ROW_UPDATED', row_code: 1, changes: { fields: { city: { before: 'São Paulo', after: 'Campinas' }, start_date: { before: null, after: '2026-12-20' } } }, performed_by_id: 1, performed_by_name: 'Ana', created_at: '2026-12-14T10:00:00.000Z' },
        { id: 1, operation: 'SUGGESTION_APPLIED', row_code: null, changes: { codes: [1, 2], unit_ids: [5, 6] }, performed_by_id: 1, performed_by_name: 'Ana', created_at: '2026-12-14T09:00:00.000Z' },
      ],
      total: 2,
      page: 1,
      page_size: 50,
    });
    renderPage();
    await table();
    await userEvent.click(screen.getByRole('button', { name: 'Histórico' }));
    const list = await screen.findByRole('list', { name: 'Alterações do cronograma' });
    expect(list).toHaveTextContent('Linha alterada (linha 1)');
    expect(list).toHaveTextContent('Cidade: São Paulo → Campinas');
    expect(list).toHaveTextContent('Data início: (vazio) → 20/12/2026');
    expect(list).toHaveTextContent('Endereços do kick-off acrescentados');
    expect(list).toHaveTextContent('linhas 1, 2');
  });
});

describe('desfazer, ordem e colagem', () => {
  it('move, converte códigos em ids e separa as linhas coladas', () => {
    const rows = [row(1), row(2), row(3)];
    expect(moveRow(rows, 3, 1, false).map((r) => r.id)).toEqual([3, 1, 2]);
    expect(moveRow(rows, 1, 3, true).map((r) => r.id)).toEqual([2, 3, 1]);
    expect(orderIds([row(10, { code: 1 }), row(11, { code: 2 }), row(12, { code: 4 })], [2, 3, 1])).toEqual([11, 10, 12]);
    expect(pastedLines('a\r\nb\r\n')).toEqual(['a', 'b']);
  });
});

describe('formatos do cronograma', () => {
  it('lê datas em dd/mm/aaaa, aaaa-mm-dd e série do Excel', () => {
    expect(parseDate('20/12/2026')).toBe('2026-12-20');
    expect(parseDate('5/1/26')).toBe('2026-01-05');
    expect(parseDate('2026-12-20')).toBe('2026-12-20');
    expect(parseDate('45292')).toBe('2024-01-01');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('amanhã')).toBeNull();
  });
  it('lê quantidades inteiras com separador de milhar', () => {
    expect(parseQuantity('1.250')).toBe(1250);
    expect(parseQuantity('42')).toBe(42);
    expect(parseQuantity('12,5')).toBeNull();
    expect(parseQuantity('-3')).toBeNull();
  });
});
