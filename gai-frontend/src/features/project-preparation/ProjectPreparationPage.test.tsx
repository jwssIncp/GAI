import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthState } from '@/features/auth/AuthContext';
import type { CurrentUser } from '@/types/api';
import { ProjectPreparationPage } from './ProjectPreparationPage';
import { preparationApi } from './preparationQueries';
import {
  ORGANIZATION_OPTION,
  type Preparation,
  type PreparationContext,
  type PreparationTemplate,
} from './preparationTypes';
import { referenceTemplate } from './referenceTemplates';

const context: PreparationContext = {
  project: {
    id: 10,
    organization_id: 1,
    name: 'Projeto Alfa',
    status: 'active',
  },
  company: { id: 1, name: 'Empresa Alfa' },
  units: [{ id: 5, name: 'Unidade Alfa', address: 'Rua Alfa' }],
  responsible_users: [{ id: 2, label: 'ana' }],
};
const seed: Preparation = {
  id: 20,
  organization_id: 1,
  project_id: 10,
  kind: 'kickoff',
  title: 'Reunião inicial',
  revision: 1,
  template_version_id: 1,
  snapshot: {
    name: 'Modelo da organização',
    version: 1,
    questions: [
      {
        id: 'flag',
        label: 'Já houve inventário?',
        category: 'Escopo',
        type: 'boolean',
        order: 0,
        required: true,
        visible: true,
        allow_not_applicable: false,
      },
      {
        id: 'details',
        label: 'Lições anteriores',
        category: 'Escopo',
        type: 'text',
        order: 1,
        required: false,
        visible: true,
        allow_not_applicable: true,
        enabled_when: [
          { question_id: 'flag', operator: 'equals', value: true },
        ],
      },
    ],
  },
  status: 'draft',
  responsible_user_id: 2,
  scheduled_date: '2028-02-29',
  due_date: null,
  notes: null,
  approved_by_id: null,
  approved_at: null,
  created_at: '2026-10-27T12:00:00Z',
  updated_at: '2026-10-27T12:00:00Z',
  progress: {
    total: 1,
    completed: 0,
    not_applicable: 0,
    pending: 1,
    hidden: 0,
    conditionally_disabled: 1,
    percent: 0,
    missing_required: ['flag'],
  },
  answers: ['flag', 'details'].map((question_id) => ({
    question_id,
    applicable: question_id === 'flag',
    state: 'pending',
    value: null,
    notes: null,
    responsible_user_id: null,
    due_date: null,
    answered_by_id: null,
    answered_at: null,
    allocations: [],
  })),
};
const model: PreparationTemplate = {
  id: 1,
  organization_id: 1,
  name: 'Modelo da organização',
  kind: 'kickoff',
  current_version: 1,
  archived_at: null,
  questions: seed.snapshot.questions,
  versions: [
    {
      version: 1,
      name: 'Modelo da organização',
      created_at: '2026-10-27T12:00:00Z',
      created_by_id: 2,
    },
  ],
};
function renderPage(keys = ['read', 'edit', 'approve'], kind = 'kickoff', search = '') {
  const user: CurrentUser = {
    id: 2,
    login: 'ana',
    email: 'ana@example.test',
    status: 'ACTIVE',
    organization_id: 1,
    permissions: keys.map((key) => ({
      key: `project-preparation:${key}`,
      scope: 'ORGANIZATION',
    })),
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
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[`/app/projects/10/preparation/${kind}${search}`]}>
          <Routes>
            <Route
              path="/app/projects/:projectId/preparation/:kind"
              element={<ProjectPreparationPage />}
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(preparationApi, 'context').mockResolvedValue(
    structuredClone(context),
  );
  vi.spyOn(preparationApi, 'list').mockResolvedValue({
    items: [structuredClone(seed)],
  });
  vi.spyOn(preparationApi, 'get').mockResolvedValue(structuredClone(seed));
  vi.spyOn(preparationApi, 'templates').mockResolvedValue({
    items: [structuredClone(model)],
  });
  vi.spyOn(preparationApi, 'template').mockResolvedValue(
    structuredClone(model),
  );
  vi.spyOn(preparationApi, 'history').mockResolvedValue({
    items: [
      {
        id: 1,
        operation: 'INSTANCE_CREATED',
        performed_by_id: 2,
        performed_by_name: 'Ana Souza',
        created_at: seed.created_at,
        changes: { snapshot: seed.snapshot },
      },
    ],
    next_before_id: null,
  });
});
describe('Project preparation UI', () => {
  it('vai direto ao kick-off: sem abas, sem empresa e unidades, sem lista nem criação', async () => {
    vi.mocked(preparationApi.get).mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByText('Carregando respostas')).toBeInTheDocument();
    expect(screen.queryByText('Empresa Alfa')).not.toBeInTheDocument();
    expect(screen.queryByText(/Unidade Alfa/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Checklist do cliente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Kick-offs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Novo kick-off/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modelos da organização' })).not.toBeInTheDocument();
  });
  it('abre o kick-off escolhido na aba Kick-off (?id=); sem ?id= abre o em andamento mais recente', async () => {
    vi.spyOn(preparationApi, 'list').mockResolvedValue({
      items: [
        { ...structuredClone(seed), id: 13, status: 'approved' },
        structuredClone(seed),
        { ...structuredClone(seed), id: 12, status: 'archived' },
      ],
    });
    renderPage(['read'], 'kickoff', '?id=13');
    await waitFor(() => expect(preparationApi.get).toHaveBeenCalledWith(10, 13));
  });
  it('sem ?id= abre o em andamento antes do concluído e nunca o arquivado', async () => {
    vi.spyOn(preparationApi, 'list').mockResolvedValue({
      items: [
        { ...structuredClone(seed), id: 13, status: 'approved' },
        { ...structuredClone(seed), id: 12, status: 'archived' },
        structuredClone(seed),
      ],
    });
    renderPage(['read']);
    await waitFor(() => expect(preparationApi.get).toHaveBeenCalledWith(10, seed.id));
    expect(preparationApi.get).not.toHaveBeenCalledWith(10, 12);
  });
  it('renders answers, dates and separate N/A/pending progress and blocks disabled question editing', async () => {
    renderPage();
    await screen.findByText('Reunião inicial', { selector: 'h2' });
    expect(
      screen.getByRole('button', { name: 'Detalhes: Já houve inventário?' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Detalhes: Lições anteriores' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('BLOQUEADO'),
    ).toBeInTheDocument();
    expect(screen.getByText(/não aplicáveis: 0/)).toBeInTheDocument();
  });
  it('filtra por situação e responde listas na linha como no sistema anterior', async () => {
    const ui = userEvent.setup();
    vi.spyOn(preparationApi, 'answers').mockResolvedValue(structuredClone(seed));
    renderPage();
    const [group] = await screen.findAllByRole('region', { name: 'Escopo' });
    expect(group).toHaveTextContent('PENDENTE');
    expect(screen.getByText('0 de 1 verificado(s)')).toBeInTheDocument();
    await ui.click(screen.getByRole('button', { name: 'Realizados' }));
    expect(screen.getByText('Nenhum item nesta situação.')).toBeInTheDocument();
    await ui.click(screen.getByRole('button', { name: 'Todos' }));
    await ui.selectOptions(
      screen.getByLabelText('Resposta: Já houve inventário?'),
      'true',
    );
    await waitFor(() =>
      expect(preparationApi.answers).toHaveBeenCalledWith(10, 20, 1, [
        expect.objectContaining({
          question_id: 'flag',
          state: 'completed',
          value: true,
        }),
      ]),
    );
    // Responder não conclui: o "Realizado" é um botão à parte, como no sistema anterior.
    expect(vi.mocked(preparationApi.answers).mock.calls[0][3][0]).not.toHaveProperty('realized');
    await ui.click(screen.getByRole('button', { name: 'Realizado: Já houve inventário?' }));
    await waitFor(() =>
      expect(preparationApi.answers).toHaveBeenLastCalledWith(10, 20, 1, [
        expect.objectContaining({ question_id: 'flag', realized: true }),
      ]),
    );
  });
  it('persists a typed answer with revision and refreshes enablement from the backend', async () => {
    const ui = userEvent.setup();
    const changed = structuredClone(seed);
    changed.revision = 2;
    changed.answers[0] = {
      ...changed.answers[0],
      state: 'completed',
      value: true,
      answered_by_id: 2,
      answered_at: seed.created_at,
    };
    changed.answers[1].applicable = true;
    changed.progress = {
      ...changed.progress,
      total: 2,
      completed: 1,
      percent: 50,
      conditionally_disabled: 0,
      missing_required: [],
    };
    vi.spyOn(preparationApi, 'answers').mockImplementation(async () => {
      vi.mocked(preparationApi.get).mockResolvedValue(changed);
      return changed;
    });
    renderPage();
    await ui.click(
      await screen.findByRole('button', {
        name: 'Detalhes: Já houve inventário?',
      }),
    );
    await ui.selectOptions(screen.getByLabelText('Situação'), 'completed');
    await ui.selectOptions(screen.getByLabelText('Resposta'), 'true');
    await ui.click(screen.getByRole('button', { name: 'Salvar resposta' }));
    await waitFor(() =>
      expect(preparationApi.answers).toHaveBeenCalledWith(10, 20, 1, [
        expect.objectContaining({
          question_id: 'flag',
          state: 'completed',
          value: true,
        }),
      ]),
    );
    expect(
      await screen.findByRole('button', {
        name: 'Detalhes: Lições anteriores',
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Resposta salva/)).toBeInTheDocument();
  });
  it('projeto sem kick-off mostra aviso, sem reaproveitar respostas de outro tipo', async () => {
    renderPage(['read'], 'client-checklist');
    expect(
      await screen.findByText('Nenhum Checklist do cliente neste projeto'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Detalhes: Já houve inventário?' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Novo checklist' }),
    ).not.toBeInTheDocument();
  });
  it('shows API errors with retry and does not show protected content', async () => {
    vi.mocked(preparationApi.context).mockRejectedValue(
      new Error('Acesso negado ao projeto'),
    );
    renderPage();
    expect(
      await screen.findByText('Acesso negado ao projeto'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Empresa Alfa')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' }),
    ).toBeInTheDocument();
  });
  it('keeps read-only access without editing/approval actions and exposes audit actor/date', async () => {
    const ui = userEvent.setup();
    renderPage(['read']);
    await screen.findByText('Reunião inicial', { selector: 'h2' });
    expect(
      screen.queryByRole('button', { name: 'Concluir' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Detalhes: Já houve inventário?' }),
    ).not.toBeInTheDocument();
    await ui.click(screen.getByRole('button', { name: 'Histórico' }));
    expect(await screen.findByText('Preparação criada')).toBeInTheDocument();
    // Quem fez a ação aparece pelo nome, nunca pelo ID técnico.
    expect(screen.getByText(/Ana Souza/)).toBeInTheDocument();
    expect(screen.queryByText(/usuário #/i)).not.toBeInTheDocument();
  });
  it('mensagem ao técnico: gera no servidor, avisa parâmetros faltantes, copia e abre o WhatsApp sem destinatário', async () => {
    const ui = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const guidance = vi.spyOn(preparationApi, 'message').mockResolvedValue({
      original: '01- Empresa: CLIENTE ALFA',
      text: '01- Empresa: CLIENTE ALFA',
      edited: false,
      stale: false,
      revision: 1,
      version: 0,
      updated_by_name: null,
      updated_at: null,
      missing_settings: ['weekend_daily_rate'],
    });
    renderPage();
    await ui.click(await screen.findByRole('button', { name: 'Mensagem ao técnico' }));
    expect(await screen.findByDisplayValue('01- Empresa: CLIENTE ALFA')).toBeInTheDocument();
    expect(guidance).toHaveBeenCalledWith(10, 20, 'guidance');
    expect(screen.getByRole('alert')).toHaveTextContent('diária de sábado, domingo ou feriado');
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      `https://wa.me/?text=${encodeURIComponent('01- Empresa: CLIENTE ALFA')}`,
    );
    await ui.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(copy).toHaveBeenCalledWith('01- Empresa: CLIENTE ALFA');
  });
  it('edita o texto do item na linha: publica no modelo e avisa quantos kick-offs em andamento mudaram', async () => {
    const ui = userEvent.setup();
    vi.spyOn(preparationApi, 'questionLabel').mockResolvedValue({
      question_id: 'flag',
      label: 'Já houve inventário?',
      original_label: 'Já houve inventário anterior?',
      template_id: 1,
      template_version: 3,
    });
    const rename = vi.spyOn(preparationApi, 'renameQuestion').mockResolvedValue({
      template_version: 4,
      migrated: 2,
      changed: true,
    });
    renderPage();
    await ui.click(await screen.findByRole('button', { name: 'Já houve inventário?' }));
    const field = await screen.findByRole('textbox', { name: 'Texto do item' });
    expect(screen.getByText('Texto original: Já houve inventário anterior?')).toBeInTheDocument();
    await ui.clear(field);
    await ui.type(field, 'Houve inventário antes?{Enter}');
    expect(rename).toHaveBeenCalledWith(10, 20, 'flag', {
      template_version: 3,
      label: 'Houve inventário antes?',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Item atualizado no modelo (versão 4). 2 kick-offs em andamento passaram a usar o novo texto; os concluídos continuam como foram fechados.',
    );
  });
  it('sem permissão de edição o texto do item não abre edição', async () => {
    renderPage(['read']);
    await screen.findByText('Reunião inicial', { selector: 'h2' });
    expect(screen.getByText('Já houve inventário?').tagName).toBe('SPAN');
    expect(screen.queryByRole('button', { name: 'Já houve inventário?' })).not.toBeInTheDocument();
  });
  it('arrasta colunas e lembra a ordem neste navegador', async () => {
    window.localStorage.clear();
    const { unmount } = renderPage();
    await screen.findByText('Reunião inicial', { selector: 'h2' });
    const headers = () =>
      within(screen.getByRole('table', { name: 'Escopo' }))
        .getAllByRole('columnheader')
        .map((th) => th.textContent);
    expect(headers()).toEqual(['Nº', 'Realizado', 'Item', 'Grupo', 'Resposta', 'Observações', 'Ações']);
    const th = (name: string) =>
      within(screen.getByRole('table', { name: 'Escopo' })).getByRole('columnheader', { name });
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(th('Observações'), { dataTransfer });
    fireEvent.dragOver(th('Item'), { dataTransfer });
    fireEvent.drop(th('Item'), { dataTransfer });
    expect(headers()).toEqual(['Nº', 'Realizado', 'Observações', 'Item', 'Grupo', 'Resposta', 'Ações']);
    unmount();
    renderPage();
    await screen.findByText('Reunião inicial', { selector: 'h2' });
    expect(headers()).toEqual(['Nº', 'Realizado', 'Observações', 'Item', 'Grupo', 'Resposta', 'Ações']);
    window.localStorage.clear();
  });
  it('recarrega a cada 15 s com a tela parada e avisa quando outro usuário alterou', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderPage();
      await screen.findByText('Reunião inicial', { selector: 'h2' });
      const get = vi.mocked(preparationApi.get);
      const calls = get.mock.calls.length;
      // Sem mudança: recarrega e não avisa.
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(calls));
      expect(screen.queryByText('Dados atualizados por outro usuário.')).not.toBeInTheDocument();
      // Campo em edição: não recarrega.
      const notes = screen.getByRole('textbox', { name: /Já houve inventário\?/ });
      notes.focus();
      const during = get.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(get.mock.calls.length).toBe(during);
      notes.blur();
      // Outro usuário salvou: nova revisão e aviso.
      get.mockResolvedValue({ ...structuredClone(seed), revision: 2 });
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(await screen.findByText('Dados atualizados por outro usuário.')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
  it('shows backend conflicts without claiming that answers were saved', async () => {
    const ui = userEvent.setup();
    vi.spyOn(preparationApi, 'answers').mockRejectedValue(
      new Error('Dados alterados; recarregue antes de salvar'),
    );
    renderPage();
    await ui.click(
      await screen.findByRole('button', {
        name: 'Detalhes: Já houve inventário?',
      }),
    );
    await ui.click(screen.getByRole('button', { name: 'Salvar resposta' }));
    expect(
      await screen.findByText('Dados alterados; recarregue antes de salvar'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Resposta salva/)).not.toBeInTheDocument();
  });
});
describe('Preparation on closed projects', () => {
  it('preserves consultation while hiding instance mutations and approval on finished projects', async () => {
    vi.spyOn(preparationApi, 'context').mockResolvedValue({
      ...context,
      project: { ...context.project, status: 'finished' },
    });
    renderPage();
    expect(
      await screen.findByText(
        'O status atual do projeto permite apenas consulta da preparação.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Novo kick-off/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Concluir' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Detalhes: Já houve inventário?' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Histórico' }),
    ).toBeInTheDocument();
  });
});
describe('Audited reference model suggestions', () => {
  it('uses stable IDs, separate definitions and explicit conditional sequence/unit contracts', () => {
    const kickoff = referenceTemplate('kickoff');
    const client = referenceTemplate('client_checklist');
    expect(kickoff.kind).not.toBe(client.kind);
    expect(new Set(kickoff.questions.map((q) => q.id)).size).toBe(
      kickoff.questions.length,
    );
    const sequence = kickoff.questions.find((q) => q.id === 'label-sequence')!;
    expect(sequence.quantity_question_id).toBe('label-quantity');
    // Só o fornecedor N/A bloqueia as etiquetas (como no sistema anterior).
    expect(sequence.enabled_when).toEqual([
      { question_id: 'label-supplier', operator: 'not_equals', value: 'N/A' },
    ]);
    // Fornecedor e despesas mostram o nome da organização (valor estável no modelo).
    expect(kickoff.questions.find((q) => q.id === 'label-supplier')!.options).toEqual([ORGANIZATION_OPTION, 'CLIENTE', 'N/A']);
    const byId = (id: string) => kickoff.questions.find((q) => q.id === id)!;
    expect(byId('scope').type).toBe('multi_select');
    expect(byId('asset-profile-other')).toMatchObject({
      type: 'text',
      required: true,
      display: 'inline',
      enabled_when: [{ question_id: 'asset-profile', operator: 'contains', value: 'OUTROS' }],
    });
    expect(byId('field-period').type).toBe('date_range');
    expect(byId('field-hours-detail').type).toBe('schedule');
    expect(byId('project-contact').type).toBe('contact');
    expect(byId('old-label-sequences')).toMatchObject({ type: 'sequence_list', quantity_question_id: 'old-label-models' });
    expect(byId('participants').type).toBe('none');
    // Pré-preenchimento a partir do contrato e das unidades (sem sobrescrever).
    expect(['scope', 'item-count', 'unit-allocation', 'travel-guidance'].map((id) => byId(id).prefill)).toEqual([
      'contract.scope',
      'contract.estimated_assets',
      'project.units',
      'contract.expenses_paid_by',
    ]);
    expect(byId('site-plan').options).toEqual(['N/A', 'SOLICITADO', 'RECEBIDO']);
    expect(client.questions.some((q) => q.type === 'unit_allocations')).toBe(
      true,
    );
    kickoff.questions[0].label = 'Alterado';
    expect(client.questions[0].label).not.toBe('Alterado');
  });
  it('keeps the client e-mail in the kick-off model, referencing only its own questions and no company name', () => {
    const kickoff = referenceTemplate('kickoff');
    expect(referenceTemplate('client_checklist').email).toBeNull();
    const email = kickoff.email!;
    const ids = new Set(kickoff.questions.map((q) => q.id));
    const blocks = [...email.header, ...email.topics, ...email.footer];
    const lines = [...blocks.flatMap((b) => b.lines), ...email.pendings];
    const texts = [email.subject, ...lines.map((l) => l.text), ...blocks.flatMap((b) => (b.empty ? [b.empty] : []))];
    const referenced = [
      ...texts.flatMap((t) => [...t.matchAll(/\{(?:q|notes|addresses):([a-z0-9-]+)/g)].map((m) => m[1])),
      ...lines.flatMap((l) => [...(l.when ?? []).map((c) => c.question_id), ...(l.unless_realized ? [l.unless_realized] : [])]),
    ];
    expect(referenced.filter((id) => !ids.has(id))).toEqual([]);
    expect(email.topics).toHaveLength(15);
    expect(texts.join('\n')).not.toMatch(/investor/i);
  });
});
