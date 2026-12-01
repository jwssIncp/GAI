import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ProjectPlateReportPage } from './ProjectPlateReportPage';
import type { PlateReport, PlateReportItem } from '@/types/api';

const mocks = vi.hoisted(() => ({ plateReport: vi.fn() }));
vi.mock('@/api/endpoints', () => ({ inventoryItemsApi: { plateReport: mocks.plateReport } }));

const item = (id: number, patch: Partial<PlateReportItem> = {}): PlateReportItem => ({
  id,
  external_item_id: null,
  new_plate: '11',
  old_plate: null,
  old_plate_2: null,
  unit_text: 'Matriz',
  location_text: 'Sala 1',
  description: `Bem ${id}`,
  technician: { user_id: 5, name: 'Ana Campos', field_agent_id: 9 },
  created_at: '2026-11-30T10:00:00.000Z',
  ...patch,
});

const report: PlateReport = {
  project_id: 10,
  generated_at: '2026-11-30T12:00:00.000Z',
  totals: { items: 4, with_new_plate: 4, numeric_new_plates: 3, non_numeric_new_plates: 0 },
  missing_new_plates: { from: 10, to: 15, count: 3, ranges: ['12-14'] },
  duplicated_new_plates: [{ plate: '11', items: [item(1), item(2, { technician: null })] }],
  duplicated_old_plates: [],
  last_new_plate_by_technician: [item(4, { new_plate: '15' })],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/app/projects/10/plate-report']}>
        <Routes>
          <Route path="/app/projects/:projectId/plate-report" element={<ProjectPlateReportPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ProjectPlateReportPage', () => {
  it('mostra furos, placas repetidas e a última placa por técnico, e reconsulta com a faixa', async () => {
    mocks.plateReport.mockResolvedValue(report);
    renderPage();
    expect(await screen.findByRole('list', { name: 'Faixas sem placa' })).toHaveTextContent('12 a 14');
    expect(screen.getByRole('table', { name: 'Placas novas repetidas' })).toHaveTextContent('Bem 2');
    expect(screen.getByRole('table', { name: 'Placas novas repetidas' })).toHaveTextContent('Escritório / importação');
    expect(screen.getByRole('table', { name: 'Última placa por técnico' })).toHaveTextContent('Ana Campos');
    expect(screen.getByText('Placas antigas repetidas', { selector: 'h2' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Placa inicial'), '1');
    await userEvent.type(screen.getByLabelText('Placa final'), '20');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar faixa' }));
    await waitFor(() => expect(mocks.plateReport).toHaveBeenLastCalledWith(10, { from: 1, to: 20 }));
  });
});
