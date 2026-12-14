import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '@/api/http';
import { PageContainer } from '@/components/base/PageContainer';
import { PageHeader } from '@/components/base/PageHeader';
import { SearchInput } from '@/components/base/SearchInput';
import { ErrorState, LoadingState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useAutoRefresh } from '@/features/project-preparation/useAutoRefresh';
import { useViewState } from '@/features/receivables/useViewPreference';
import { cn } from '@/utils/cn';
import {
  STATUSES,
  scheduleApi,
  scheduleKeys,
  statusLabels,
  type Edit,
  type ScheduleField,
  type ScheduleRow,
  type ScheduleStatus,
  type ScheduleView,
} from './scheduleApi';
import {
  CODE_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  SCHEDULE_COLUMNS,
  compareRows,
  displayValue,
  parseCell,
  searchKey,
  type ScheduleColumn,
} from './scheduleFormat';
import { ScheduleHistoryDrawer } from './ScheduleHistoryDrawer';
import {
  UNDO_LIMIT,
  beforeOf,
  moveRow,
  orderIds,
  pastedLines,
  valuesOf,
  type UndoEntry,
  type UndoStep,
} from './scheduleUndo';

/** Cores da situação, as mesmas do Netlify (fundo da linha e barra no Código Investor). */
const statusStyle: Record<ScheduleStatus, { row: string; bar: string; text: string }> = {
  waiting: { row: '', bar: '#8A949E', text: 'text-[#8A949E]' },
  in_progress: { row: 'bg-[#FDF6E3] dark:bg-amber-950/30', bar: '#B8860B', text: 'text-[#B8860B]' },
  completed: { row: 'bg-[#E8F5EC] dark:bg-emerald-950/30', bar: '#2E7D5B', text: 'text-[#2E7D5B]' },
  cancelled: { row: 'bg-[#FBEEF0] dark:bg-rose-950/30', bar: '#B23A48', text: 'text-[#B23A48]' },
};
const SELECT_WIDTH = 40;
const REMOVE_WIDTH = 44;

type SortKey = ScheduleField | 'code';
type Sort = { key: SortKey; direction: 'asc' | 'desc' } | null;
type Confirm = {
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'danger' | 'primary';
  run: () => Promise<unknown>;
};

const isWidths = (v: unknown): v is Record<string, number> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every((n) => typeof n === 'number' && n >= MIN_COLUMN_WIDTH);
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const shown = (text: string) => (text ? `“${text}”` : '(vazio)');

/**
 * Cronograma do inventário (aba "Cronograma" do Inventário no Netlify): uma linha por endereço
 * a inventariar, com datas, quantidades, contato e técnico. As unidades do item ENDEREÇOS do
 * kick-off entram sozinhas. Cada alteração grava só a linha mexida e confere a revisão dela,
 * então duas pessoas em linhas diferentes não se atrapalham.
 */
export function InventorySchedulePage() {
  const projectId = Number(useParams().projectId);
  const client = useQueryClient();
  const query = useQuery({ queryKey: scheduleKeys.view(projectId), queryFn: () => scheduleApi.get(projectId) });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ScheduleStatus | ''>('');
  const [sort, setSort] = useState<Sort>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [reset, setReset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [hidden, setHidden] = useViewState('inventory-schedule.hidden', false, isBoolean);
  const [savedWidths, saveWidths] = useViewState('inventory-schedule.widths', {}, isWidths);
  const [liveWidths, setLiveWidths] = useState<Record<string, number> | null>(null);
  const widths = liveWidths ?? savedWidths;
  const [past, setPast] = useState<UndoEntry[]>([]);
  const [future, setFuture] = useState<UndoEntry[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ id: number; after: boolean } | null>(null);
  const topScroll = useRef<HTMLDivElement>(null);
  const bodyScroll = useRef<HTMLDivElement>(null);

  const data = query.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const canEdit = Boolean(data?.can_edit);

  useAutoRefresh({
    enabled: Boolean(data),
    data,
    refetch: () => query.refetch(),
    onRemoteChange: () => setNotice('Dados atualizados por outro usuário.'),
  });

  const visible = useMemo(() => {
    const term = searchKey(search.trim());
    let list = rows.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (!term) return true;
      const text = [String(row.code), statusLabels[row.status], ...SCHEDULE_COLUMNS.map((column) => displayValue(row, column))].join(' ');
      return searchKey(text).includes(term);
    });
    if (sort) list = [...list].sort((a, b) => compareRows(a, b, sort.key, sort.direction));
    return list;
  }, [rows, search, statusFilter, sort]);

  const selectedRows = rows.filter((row) => selected.has(row.id));
  const widthOf = (column: ScheduleColumn) => widths[column.key] ?? column.width;
  const totalWidth = SELECT_WIDTH + (widths.code ?? CODE_COLUMN_WIDTH) + SCHEDULE_COLUMNS.reduce((sum, c) => sum + widthOf(c), 0) + REMOVE_WIDTH;

  // ---- cache -------------------------------------------------------------
  const patchView = (change: (view: ScheduleView) => ScheduleView) =>
    client.setQueryData<ScheduleView>(scheduleKeys.view(projectId), (view) => (view ? change(view) : view));
  const replaceRows = (updated: ScheduleRow[]) =>
    patchView((view) => ({ ...view, rows: view.rows.map((row) => updated.find((u) => u.id === row.id) ?? row) }));

  /** Conflito de revisão (409): avisa, recarrega e fecha a confirmação. Outros erros ficam no diálogo. */
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setConfirmError(null);
    try {
      await action();
      setConfirm(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConfirm(null);
        setNotice(error.message);
        setReset((n) => n + 1);
        void query.refetch();
      } else {
        setConfirmError(error instanceof Error ? error.message : 'Não foi possível salvar.');
      }
    } finally {
      setBusy(false);
    }
  }
  function ask(next: Confirm) {
    setConfirmError(null);
    setNotice('');
    setConfirm(next);
  }
  function cancelConfirm(open: boolean) {
    if (open || busy) return;
    setConfirm(null);
    setReset((n) => n + 1); // a célula volta ao valor gravado
  }

  const updateRow = (row: ScheduleRow, values: Edit) =>
    scheduleApi.updateRow(projectId, row, values).then((updated) => replaceRows([updated]));

  // ---- desfazer / refazer -------------------------------------------------
  function record(entry: UndoEntry) {
    setPast((list) => [...list, entry].slice(-UNDO_LIMIT));
    setFuture([]);
  }
  const current = () => client.getQueryData<ScheduleView>(scheduleKeys.view(projectId));
  const rowByCode = (code: number) => {
    const row = current()?.rows.find((candidate) => candidate.code === code);
    if (!row) throw new Error(`A linha ${code} não está mais no cronograma.`);
    return row;
  };
  async function execute(steps: UndoStep[]) {
    for (const step of steps) {
      if (step.kind === 'update') await updateRow(rowByCode(step.code), step.values);
      else if (step.kind === 'delete') {
        for (const code of step.codes) {
          const row = rowByCode(code);
          const result = await scheduleApi.deleteRow(projectId, row);
          patchView((view) => ({ ...view, revision: result.revision, rows: view.rows.filter((r) => r.id !== row.id) }));
        }
      } else if (step.kind === 'add') {
        const result = await scheduleApi.addRows(projectId, step.rows, step.position);
        patchView((view) => ({ ...view, revision: result.revision, rows: [...view.rows, ...result.rows] }));
      } else {
        const view = current();
        if (!view) continue;
        client.setQueryData(scheduleKeys.view(projectId), await scheduleApi.reorder(projectId, view.revision, orderIds(view.rows, step.codes)));
      }
    }
  }
  async function travel(direction: 'undo' | 'redo') {
    const stack = direction === 'undo' ? past : future;
    const entry = stack[stack.length - 1];
    if (!entry || undoing) return;
    setUndoing(true);
    setNotice('');
    const pop = direction === 'undo' ? setPast : setFuture;
    const push = direction === 'undo' ? setFuture : setPast;
    try {
      await execute(direction === 'undo' ? entry.undo : entry.redo);
      pop((list) => list.slice(0, -1));
      push((list) => [...list, entry].slice(-UNDO_LIMIT));
      setNotice(`${direction === 'undo' ? 'Desfeito' : 'Refeito'}: ${entry.label}.`);
    } catch (error) {
      // Outro usuário mexeu nessas linhas: o passo deixa de valer.
      pop((list) => list.slice(0, -1));
      setNotice(error instanceof Error ? error.message : 'Não foi possível desfazer.');
    } finally {
      setSelected(new Set());
      setReset((n) => n + 1);
      setUndoing(false);
      void query.refetch();
    }
  }
  const travelRef = useRef(travel);
  useEffect(() => {
    travelRef.current = travel;
  });
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const redo = key === 'y' || (key === 'z' && event.shiftKey);
      if (key !== 'z' && !redo) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const active = document.activeElement;
      // Texto sendo digitado (ou outro campo da tela): fica o desfazer do próprio campo.
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) {
        const inTable = active instanceof HTMLInputElement && active.type === 'text' && active.closest('[data-schedule-table]');
        if (!inTable || active.value !== active.defaultValue) return;
      }
      event.preventDefault();
      void travelRef.current(redo ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- edição na célula ---------------------------------------------------
  function commitCell(row: ScheduleRow, column: ScheduleColumn, text: string) {
    const before = displayValue(row, column);
    if (text.trim() === before) return;
    const parsed = parseCell(column, text);
    if (!parsed.ok) {
      setNotice(parsed.message);
      setReset((n) => n + 1);
      return;
    }
    if (parsed.value === row[column.key]) {
      setReset((n) => n + 1);
      return;
    }
    const after = displayValue({ ...row, [column.key]: parsed.value } as ScheduleRow, column);
    ask({
      title: 'Confirmar alteração?',
      description: `${column.label}, linha ${row.code}\nDe: ${shown(before)}\nPara: ${shown(after)}`,
      confirmLabel: 'Confirmar',
      variant: 'primary',
      run: () => saveCell(row, column, { [column.key]: parsed.value } as Edit),
    });
  }
  function clearCell(row: ScheduleRow, column: ScheduleColumn) {
    const before = displayValue(row, column);
    if (!before) {
      setReset((n) => n + 1);
      return;
    }
    ask({
      title: 'Confirmar limpeza da célula?',
      description: `${column.label}, linha ${row.code}\nDe: ${shown(before)}\nPara: (vazio)`,
      confirmLabel: 'Limpar',
      variant: 'primary',
      run: () => saveCell(row, column, { [column.key]: null } as Edit),
    });
  }
  async function saveCell(row: ScheduleRow, column: ScheduleColumn, values: Edit) {
    await updateRow(row, values);
    record({
      label: `${column.label} da linha ${row.code}`,
      undo: [{ kind: 'update', code: row.code, values: beforeOf(row, values) }],
      redo: [{ kind: 'update', code: row.code, values }],
    });
  }

  /** Colar em série: cada linha do texto vai para a mesma coluna, de cima para baixo; faltando linhas, cria no fim. */
  function onCellPaste(event: ClipboardEvent<HTMLInputElement>, row: ScheduleRow, column: ScheduleColumn) {
    const lines = pastedLines(event.clipboardData.getData('text'));
    if (lines.length < 2 && !lines[0]?.includes('\t')) return;
    event.preventDefault();
    if (lines.some((line) => line.includes('\t'))) {
      setNotice('Cole uma coluna de cada vez: os valores vão para esta coluna, nesta linha e nas de baixo.');
      return;
    }
    const values: Array<string | number | null> = [];
    for (const [index, line] of lines.entries()) {
      const parsed = parseCell(column, line);
      if (!parsed.ok) {
        setNotice(`Linha ${index + 1} do texto colado: ${parsed.message}`);
        return;
      }
      values.push(parsed.value);
    }
    const start = visible.findIndex((candidate) => candidate.id === row.id);
    const targets = visible.slice(start, start + values.length);
    const extra = values.slice(targets.length);
    const changes = targets
      .map((target, index) => ({ target, value: values[index] }))
      .filter(({ target, value }) => target[column.key] !== value);
    if (!changes.length && !extra.length) return;
    ask({
      title: 'Colar em série?',
      description:
        `${values.length} valores na coluna ${column.label}, a partir da linha ${row.code}.` +
        (changes.length ? `\n${changes.length} ${changes.length === 1 ? 'linha é alterada' : 'linhas são alteradas'}.` : '') +
        (extra.length ? `\n${extra.length} ${extra.length === 1 ? 'linha nova é criada' : 'linhas novas são criadas'} no fim.` : ''),
      confirmLabel: 'Colar',
      variant: 'primary',
      run: async () => {
        const undo: UndoStep[] = [];
        const redo: UndoStep[] = [];
        try {
          for (const { target, value } of changes) {
            const edit = { [column.key]: value } as Edit;
            await updateRow(target, edit);
            undo.unshift({ kind: 'update', code: target.code, values: beforeOf(target, edit) });
            redo.push({ kind: 'update', code: target.code, values: edit });
          }
          if (extra.length) {
            const result = await scheduleApi.addRows(projectId, extra.map((value) => ({ values: { [column.key]: value } as Edit })));
            patchView((view) => ({ ...view, revision: result.revision, rows: [...view.rows, ...result.rows] }));
            undo.unshift({ kind: 'delete', codes: result.rows.map((created) => created.code) });
            redo.push({ kind: 'add', rows: result.rows.map((created) => ({ code: created.code, values: { [column.key]: created[column.key] } as Edit })) });
          }
        } finally {
          if (undo.length) record({ label: `colagem na coluna ${column.label}`, undo, redo });
        }
      },
    });
  }
  function onCellKey(event: KeyboardEvent<HTMLInputElement>, row: ScheduleRow, column: ScheduleColumn) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape' || (event.ctrlKey && (event.key === 'Delete' || event.key === 'Backspace'))) {
      event.preventDefault();
      clearCell(row, column);
    }
  }

  // ---- linhas -------------------------------------------------------------
  async function addRow() {
    setAdding(true);
    setNotice('');
    try {
      const result = await scheduleApi.addRows(projectId, [{}]);
      patchView((view) => ({ ...view, revision: result.revision, rows: [...view.rows, ...result.rows] }));
      setSort(null);
      const created = result.rows[0];
      if (created)
        record({
          label: `linha ${created.code} adicionada`,
          undo: [{ kind: 'delete', codes: [created.code] }],
          redo: [{ kind: 'add', rows: [{ code: created.code, values: {} }], position: created.position - 1 }],
        });
      requestAnimationFrame(() =>
        document.querySelector<HTMLInputElement>(`[data-row="${result.rows[0]?.id}"] input[type="text"]`)?.focus(),
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível adicionar a linha.');
    } finally {
      setAdding(false);
    }
  }
  function removeRow(row: ScheduleRow) {
    ask({
      title: 'Remover esta linha do cronograma?',
      description: `Código Investor ${row.code}${row.address ? ` — ${row.address}` : ''}.`,
      confirmLabel: 'Remover',
      variant: 'danger',
      run: async () => {
        const result = await scheduleApi.deleteRow(projectId, row);
        patchView((view) => ({ ...view, revision: result.revision, rows: view.rows.filter((r) => r.id !== row.id) }));
        setSelected((current) => {
          const next = new Set(current);
          next.delete(row.id);
          return next;
        });
        record({
          label: `linha ${row.code} removida`,
          undo: [{ kind: 'add', rows: [{ code: row.code, values: valuesOf(row) }], position: row.position - 1 }],
          redo: [{ kind: 'delete', codes: [row.code] }],
        });
        void query.refetch();
      },
    });
  }
  function markSelected(status: ScheduleStatus) {
    const target = selectedRows;
    ask({
      title: 'Alterar o status das linhas selecionadas?',
      description: `${target.length} ${target.length === 1 ? 'linha passa' : 'linhas passam'} para “${statusLabels[status]}”.`,
      confirmLabel: 'Alterar',
      variant: 'primary',
      run: async () => {
        const result = await scheduleApi.bulk(projectId, 'status', target, status);
        replaceRows(result.rows);
        setSelected(new Set());
        record({
          label: `situação “${statusLabels[status]}” em ${target.length} ${target.length === 1 ? 'linha' : 'linhas'}`,
          undo: target.map((row) => ({ kind: 'update', code: row.code, values: { status: row.status } })),
          redo: target.map((row) => ({ kind: 'update', code: row.code, values: { status } })),
        });
      },
    });
  }
  function clearSelected() {
    const target = selectedRows;
    ask({
      title: 'Limpar o conteúdo das linhas selecionadas?',
      description: `${target.length} ${target.length === 1 ? 'linha fica' : 'linhas ficam'} vazias. O Código Investor e a situação não mudam.`,
      confirmLabel: 'Limpar conteúdo',
      variant: 'danger',
      run: async () => {
        const result = await scheduleApi.bulk(projectId, 'clear', target);
        replaceRows(result.rows);
        setSelected(new Set());
        const cleared = Object.fromEntries(SCHEDULE_COLUMNS.map((column) => [column.key, null])) as Edit;
        record({
          label: `limpeza de ${target.length} ${target.length === 1 ? 'linha' : 'linhas'}`,
          undo: target.map((row) => ({ kind: 'update', code: row.code, values: beforeOf(row, cleared) })),
          redo: target.map((row) => ({ kind: 'update', code: row.code, values: cleared })),
        });
      },
    });
  }
  function restoreSuggestion() {
    if (!data) return;
    const count = rows.length;
    ask({
      title: 'Restaurar sugestão do kick-off?',
      description: `${count === 1 ? 'A linha atual será apagada' : `As ${count} linhas atuais serão apagadas`}, com datas, quantidades encontradas e situações. O cronograma é montado de novo com os endereços do kick-off e o Código Investor recomeça em 1.`,
      confirmLabel: 'Restaurar sugestão',
      variant: 'danger',
      run: async () => {
        const view = await scheduleApi.restoreSuggestion(projectId, data.revision);
        client.setQueryData(scheduleKeys.view(projectId), view);
        setSelected(new Set());
        setSort(null);
        // Os códigos recomeçam: os passos anteriores deixam de valer.
        setPast([]);
        setFuture([]);
      },
    });
  }

  // ---- seleção, ordem e largura -------------------------------------------
  function toggle(id: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const allVisibleSelected = visible.length > 0 && visible.every((row) => selected.has(row.id));
  function toggleAll() {
    setSelected(allVisibleSelected ? new Set() : new Set(visible.map((row) => row.id)));
  }
  function cycleSort(key: SortKey) {
    setSort((current) => {
      if (!current || current.key !== key) return { key, direction: 'asc' };
      return current.direction === 'asc' ? { key, direction: 'desc' } : null;
    });
  }
  function onRowDragOver(event: DragEvent<HTMLTableRowElement>, row: ScheduleRow) {
    if (dragId === null) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > box.top + box.height / 2;
    if (drop?.id !== row.id || drop.after !== after) setDrop({ id: row.id, after });
  }
  async function onRowDrop(event: DragEvent<HTMLTableRowElement>, target: ScheduleRow) {
    event.preventDefault();
    const dragged = dragId;
    const after = drop?.after ?? false;
    setDragId(null);
    setDrop(null);
    if (!data || dragged === null || dragged === target.id) return;
    const next = moveRow(rows, dragged, target.id, after);
    if (next.every((row, index) => row.id === rows[index].id)) return;
    setNotice('');
    try {
      const view = await scheduleApi.reorder(projectId, data.revision, next.map((row) => row.id));
      client.setQueryData(scheduleKeys.view(projectId), view);
      setSort(null); // arrastar desfaz a ordenação por coluna, como no Netlify
      const movedCode = rows.find((row) => row.id === dragged)?.code;
      record({
        label: `linha ${movedCode} movida`,
        undo: [{ kind: 'order', codes: rows.map((row) => row.code) }],
        redo: [{ kind: 'order', codes: next.map((row) => row.code) }],
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível mudar a ordem.');
      void query.refetch();
    }
  }
  function startResize(event: ReactPointerEvent, key: string, start: number) {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    let latest = { ...widths };
    const move = (e: PointerEvent) => {
      latest = { ...latest, [key]: Math.max(MIN_COLUMN_WIDTH, Math.round(start + e.clientX - startX)) };
      setLiveWidths(latest);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      saveWidths(latest);
      setLiveWidths(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  const syncScroll = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
  };

  const header = (key: SortKey, label: string, width: number) => {
    const active = sort?.key === key ? sort.direction : null;
    return (
      <th
        key={key}
        scope="col"
        aria-sort={active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'}
        className="sticky top-0 z-10 border-b border-r border-border bg-muted p-0 text-left text-xs font-semibold"
        style={{ width }}
      >
        <div className="relative flex items-center">
          <button type="button" className="flex-1 truncate px-2 py-2 text-left hover:text-primary" onClick={() => cycleSort(key)}>
            {label}
            {active ? <span aria-hidden="true">{active === 'asc' ? ' ▲' : ' ▼'}</span> : null}
          </button>
          <span
            role="separator"
            aria-orientation="vertical"
            aria-label={`Largura da coluna ${label}`}
            className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40"
            onPointerDown={(event) => startResize(event, key, width)}
          />
        </div>
      </th>
    );
  };

  const filtered = Boolean(search.trim() || statusFilter);
  return (
    <PageContainer>
      <PageHeader
        title="Cronograma"
        description="Endereços do inventário com datas, quantidades, contato e técnico. As unidades do item ENDEREÇOS do kick-off entram sozinhas, uma única vez."
        action={
          <div className="flex flex-wrap gap-2">
            {canEdit && data && data.revision > 0 ? (
              <Button variant="outline" onClick={restoreSuggestion}>Restaurar sugestão</Button>
            ) : null}
            <Button variant="outline" onClick={() => setHistoryOpen(true)}>Histórico</Button>
            <Button variant="outline" onClick={() => setHidden(!hidden)} aria-expanded={!hidden}>
              {hidden ? 'Mostrar' : 'Ocultar'}
            </Button>
          </div>
        }
      />
      {notice ? (
        <p role="status" className="rounded-lg border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
      ) : data && !hidden ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar em qualquer coluna…" />
            <select
              aria-label="Filtrar por situação"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as ScheduleStatus | '')}
            >
              <option value="">Status: todos</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>{statusLabels[status]}</option>
              ))}
            </select>
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setStatusFilter(''); }}>
                Limpar filtros
              </Button>
            ) : null}
            <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">
              {visible.length} de {rows.length} {rows.length === 1 ? 'linha' : 'linhas'}
            </span>
          </div>

          {canEdit && selectedRows.length ? (
            <div role="toolbar" aria-label="Ações nas linhas selecionadas" className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary-subtle px-3 py-2 text-sm">
              <span>
                {selectedRows.length} {selectedRows.length === 1 ? 'linha selecionada' : 'linhas selecionadas'} · Marcar como
              </span>
              {(['completed', 'in_progress', 'waiting', 'cancelled'] as ScheduleStatus[]).map((status) => (
                <Button key={status} size="sm" variant="outline" onClick={() => markSelected(status)}>
                  {statusLabels[status]}
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={clearSelected}>Limpar conteúdo</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Desmarcar</Button>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Nenhum endereço cadastrado no Kick-off deste projeto.
            </p>
          ) : (
            <div className="rounded-lg border border-border">
              <div ref={topScroll} className="overflow-x-auto" aria-hidden="true" onScroll={() => syncScroll(topScroll.current, bodyScroll.current)}>
                <div style={{ width: totalWidth, height: 1 }} />
              </div>
              <div ref={bodyScroll} className="max-h-[62vh] overflow-auto" onScroll={() => syncScroll(bodyScroll.current, topScroll.current)}>
                <table data-schedule-table className="table-fixed border-collapse text-sm" style={{ width: totalWidth }} aria-label="Cronograma do inventário">
                  <thead>
                    <tr>
                      <th scope="col" className="sticky top-0 z-10 border-b border-r border-border bg-muted" style={{ width: SELECT_WIDTH }}>
                        {canEdit ? (
                          <input type="checkbox" aria-label="Selecionar todas as linhas exibidas" checked={allVisibleSelected} onChange={toggleAll} />
                        ) : null}
                      </th>
                      {header('code', 'Código Investor', widths.code ?? CODE_COLUMN_WIDTH)}
                      {SCHEDULE_COLUMNS.map((column) => header(column.key, column.label, widthOf(column)))}
                      <th scope="col" className="sticky top-0 z-10 border-b border-border bg-muted" style={{ width: REMOVE_WIDTH }}>
                        <span className="sr-only">Remover</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => {
                      const style = statusStyle[row.status];
                      return (
                        <tr
                          key={row.id}
                          data-row={row.id}
                          className={cn('border-b border-border', style.row, dragId === row.id && 'opacity-50')}
                          style={drop?.id === row.id ? { boxShadow: `inset 0 ${drop.after ? '-3px' : '3px'} 0 #2563EB` } : undefined}
                          onDragOver={(event) => onRowDragOver(event, row)}
                          onDrop={(event) => void onRowDrop(event, row)}
                        >
                          <td className="border-r border-border text-center">
                            {canEdit ? (
                              <input type="checkbox" aria-label={`Selecionar linha ${row.code}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
                            ) : null}
                          </td>
                          <td
                            className={cn('border-r border-border px-2 py-1', canEdit && 'cursor-grab active:cursor-grabbing')}
                            style={{ borderLeft: `4px solid ${style.bar}` }}
                            draggable={canEdit}
                            title={canEdit ? 'Arraste para mudar a ordem' : undefined}
                            aria-label={canEdit ? `Linha ${row.code}: arraste para mudar a ordem` : undefined}
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', String(row.code));
                              setDragId(row.id);
                            }}
                            onDragEnd={() => {
                              setDragId(null);
                              setDrop(null);
                            }}
                          >
                            <div className="font-semibold tabular-nums">{row.code}</div>
                            <div className={cn('text-[0.6875rem] font-medium', style.text)}>{statusLabels[row.status]}</div>
                          </td>
                          {SCHEDULE_COLUMNS.map((column) => {
                            const value = displayValue(row, column);
                            return (
                              <td key={column.key} className="border-r border-border p-0">
                                {canEdit ? (
                                  <input
                                    key={`${row.revision}-${reset}`}
                                    type="text"
                                    defaultValue={value}
                                    aria-label={`${column.label}, linha ${row.code}`}
                                    title={value || undefined}
                                    inputMode={column.kind === 'number' ? 'numeric' : undefined}
                                    placeholder={column.kind === 'date' ? 'dd/mm/aaaa' : undefined}
                                    className={cn(
                                      'w-full bg-transparent px-2 py-1.5 outline-none placeholder:text-muted-foreground/40 focus:bg-card focus:ring-2 focus:ring-inset focus:ring-ring',
                                      column.kind === 'number' && 'text-right tabular-nums',
                                      column.kind === 'state' && 'uppercase',
                                    )}
                                    onBlur={(event) => commitCell(row, column, event.currentTarget.value)}
                                    onKeyDown={(event) => onCellKey(event, row, column)}
                                    onPaste={(event) => onCellPaste(event, row, column)}
                                  />
                                ) : (
                                  <div className={cn('truncate px-2 py-1.5', column.kind === 'number' && 'text-right tabular-nums')} title={value || undefined}>
                                    {value}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td className="text-center">
                            {canEdit ? (
                              <button
                                type="button"
                                className="rounded px-2 py-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                aria-label={`Remover linha ${row.code}`}
                                onClick={() => removeRow(row)}
                              >
                                ✕
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {visible.length === 0 ? (
                  <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma linha com esses filtros.</p>
                ) : null}
              </div>
            </div>
          )}

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void addRow()} loading={adding} disabled={adding}>
                + Adicionar linha
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!past.length || undoing}
                title={past.length ? `Desfazer: ${past[past.length - 1].label} (Ctrl+Z)` : 'Nada para desfazer'}
                onClick={() => void travel('undo')}
              >
                ↶ Desfazer
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!future.length || undoing}
                title={future.length ? `Refazer: ${future[future.length - 1].label} (Ctrl+Y)` : 'Nada para refazer'}
                onClick={() => void travel('redo')}
              >
                ↷ Refazer
              </Button>
              <span className="text-xs text-muted-foreground">Cole uma coluna do Excel numa célula para preencher em série.</span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Cronograma só para consulta.</p>
          )}
        </div>
      ) : null}

      <ScheduleHistoryDrawer projectId={projectId} open={historyOpen} onOpenChange={setHistoryOpen} />
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={cancelConfirm}
        title={confirm?.title ?? ''}
        description={confirm?.description ?? ''}
        confirmLabel={confirm?.confirmLabel}
        variant={confirm?.variant}
        busy={busy}
        error={confirmError}
        onConfirm={() => confirm && void run(confirm.run)}
      />
    </PageContainer>
  );
}
