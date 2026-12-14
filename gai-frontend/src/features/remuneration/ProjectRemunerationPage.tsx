import { Fragment, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useActionFromUrl } from "@/hooks/useActionFromUrl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ChevronRight, CreditCard, Download, Pencil, Plus, RotateCcw, Trash2, XCircle } from "lucide-react";
import { PageContainer } from "@/components/base/PageContainer";
import { SectionTitle } from "@/components/base/SectionTitle";
import { DataPanel } from "@/components/base/DataPanel";
import { Kpi, KpiGrid } from "@/components/base/Cards";
import { FilterPanel } from "@/components/base/FilterPanel";
import { ErrorState, LoadingState } from "@/components/base/States";
import { StatusBadge } from "@/components/base/StatusBadge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, ModalForm } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast-context";
import { usePermissions } from "@/features/auth/usePermissions";
import { projectKeys } from "@/features/projects/projectQueries";
import { useProjectLabel } from "@/features/projects/useProjectLabel";
import { BRAZILIAN_STATES } from "@/features/field-agents/brazilianStates";
import { formatMoney } from "@/utils/format";
import { RemunerationForm, type RemunerationPreset } from "./RemunerationForm";
import { groupByAgent } from "./remunerationGroups";
import {
  remunerationApi,
  remunerationKeys,
  statusLabel,
  type RemunerationFilters,
  type RemunerationInput,
  type RemunerationItem,
  type RemunerationStatusGroup,
} from "./remunerationApi";

const civil = (value: string | null) => (value ? value.split("-").reverse().join("/") : null);
const MONEY_COLUMNS = new Set(["Diária", "Adicional", "Total", "Descontos", "Final"]);
const moneyCell = "numeric border-b px-2 py-2.5 text-right";
const doneText = {
  approve: "Lançamento aprovado.",
  pay: "Pagamento registrado.",
  cancel: "Lançamento cancelado.",
  reopen: "Lançamento reaberto para edição.",
  delete: "Lançamento excluído.",
} as const;

export function ProjectRemunerationPage() {
  const projectId = Number(useParams().projectId);
  const label = useProjectLabel(projectId);
  const { hasPermission } = usePermissions();
  const { toast } = useToast();
  const cache = useQueryClient();
  const [filters, setFilters] = useState<RemunerationFilters>({ status_group: "all" });
  const [listHidden, setListHidden] = useState(false);
  /** Inventariantes com os pagamentos recolhidos (por padrão, tudo aberto). */
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const toggleGroup = (id: number) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [form, setForm] = useState<
    { mode: "create"; preset?: RemunerationPreset } | { mode: "edit"; item: RemunerationItem } | null
  >(null);
  const [action, setAction] = useState<{ kind: "approve" | "pay" | "cancel" | "reopen" | "delete"; item: RemunerationItem } | null>(null);
  const [payDate, setPayDate] = useState("");
  const [reason, setReason] = useState("");
  /** Falha fora dos diálogos (ex.: exportar); sucesso vai para o toast. */
  const [feedback, setFeedback] = useState<string | null>(null);
  const query = useQuery({
    queryKey: remunerationKeys.project(projectId, filters),
    queryFn: () => remunerationApi.project(projectId, filters),
    enabled: Number.isFinite(projectId),
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: remunerationKeys.all });
    await cache.invalidateQueries({ queryKey: ["finance", "project", projectId] });
    await cache.invalidateQueries({ queryKey: projectKeys.dashboard(projectId) });
  };
  const save = useMutation({
    mutationFn: (payload: RemunerationInput) =>
      form?.mode === "edit"
        ? remunerationApi.update(projectId, form.item.id, payload)
        : remunerationApi.create(projectId, payload),
    onSuccess: async () => {
      await refresh();
      setFeedback(null);
      toast({ title: form?.mode === "edit" ? "Lançamento atualizado." : "Lançamento criado.", tone: "success" });
      setForm(null);
    },
  });
  const run = useMutation({
    mutationFn: async () => {
      if (!action) return;
      const id = action.item.id;
      if (action.kind === "approve") return remunerationApi.approve(projectId, id);
      if (action.kind === "pay") return remunerationApi.markAsPaid(projectId, id, payDate || undefined);
      if (action.kind === "cancel") return remunerationApi.cancel(projectId, id);
      if (action.kind === "reopen") return remunerationApi.reopen(projectId, id, reason.trim());
      return remunerationApi.remove(projectId, id);
    },
    onSuccess: async () => {
      await refresh();
      setFeedback(null);
      if (action) toast({ title: doneText[action.kind], tone: "success" });
      setAction(null);
    },
  });
  // abre um diálogo de ação sem o erro da ação anterior
  const openAction = (next: NonNullable<typeof action>) => {
    run.reset();
    setAction(next);
  };

  const data = query.data;
  // "Novo pagamento" do Resumo do projeto: abre o formulário de lançamento.
  useActionFromUrl("new", () => setForm({ mode: "create" }), Boolean(data) && hasPermission("payments:create"));
  const requireApproval = data?.parameters.require_approval ?? true;
  const groups = useMemo(() => groupByAgent(data?.items ?? []), [data]);
  const canPay = (item: RemunerationItem) =>
    item.status === "approved" || (!requireApproval && item.status === "pending");
  const states = useMemo(
    () => [...new Set([...(data?.items.map((i) => i.state) ?? []), ...BRAZILIAN_STATES])].filter(Boolean) as string[],
    [data],
  );

  async function exportList() {
    try {
      const blob = await remunerationApi.exportFile(projectId, filters);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `remuneracao-projeto-${projectId}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setFeedback((error as Error).message);
    }
  }

  /** Linha de um lançamento (dentro do grupo do inventariante). */
  const itemRow = (item: RemunerationItem) => (
      <tr key={item.id} className="hover:bg-primary/[0.05]">
        <td className="max-w-[10rem] border-b px-2 py-2.5 font-medium">
          {item.field_agent_name}
          <span className="block text-xs font-normal text-muted-foreground">UF {item.state ?? "—"}</span>
        </td>
        <td className="whitespace-nowrap border-b px-2 py-2.5">
          <span className="flex flex-col leading-tight">
            <span>{civil(item.start_date)}</span>
            <span className="text-xs text-muted-foreground">a {civil(item.end_date)} · {item.days} {item.days === 1 ? "dia" : "dias"}</span>
          </span>
        </td>
        <td className="whitespace-nowrap border-b px-2 py-2.5">
          {item.expected_payment_date ? (
            civil(item.expected_payment_date)
          ) : item.status === "paid" || item.status === "cancelled" ? (
            "—"
          ) : (
            <span className="rounded bg-destructive/10 px-2 py-0.5 font-semibold text-destructive-text">Informar</span>
          )}
        </td>
        <td className="whitespace-nowrap border-b px-2 py-2.5" title={item.payment_date ? "Data real de pagamento" : undefined}>
          {item.status === "paid" ? civil(item.payment_date) : ""}
        </td>
        <td className={moneyCell}>{formatMoney(item.daily_rate)}</td>
        <td className={moneyCell}>{formatMoney(item.additional_amount)}</td>
        <td className={moneyCell}>
          {formatMoney(item.total_amount)}
          {item.total_manual ? <span className="ml-auto mt-0.5 block w-fit rounded bg-warning-subtle px-1.5 text-xs font-semibold text-warning-text" title="Valor informado manualmente">manual</span> : null}
        </td>
        <td className={moneyCell}>{formatMoney(item.discount_amount)}</td>
        <td className={`${moneyCell} font-semibold`}>{formatMoney(item.final_amount)}</td>
        <td className="border-b px-2 py-2.5"><StatusBadge finance={item.status} label={statusLabel[item.status]} /></td>
        <td className="whitespace-nowrap border-b px-2 py-2.5 md:sticky md:right-0 md:bg-card">
          <div className="flex gap-0.5">
            {hasPermission("payments:update") && item.status === "pending" ? (
              <Button type="button" variant="ghost" className="size-8" title={`Editar lançamento de ${item.field_agent_name}`} aria-label={`Editar lançamento de ${item.field_agent_name}`} onClick={() => { save.reset(); setForm({ mode: "edit", item }); }}><Pencil size={16} /></Button>
            ) : null}
            {requireApproval && hasPermission("payments:approve") && item.status === "pending" ? (
              <Button type="button" variant="ghost" className="size-8" title={`Aprovar lançamento de ${item.field_agent_name}`} aria-label={`Aprovar lançamento de ${item.field_agent_name}`} onClick={() => openAction({ kind: "approve", item })}><CheckCircle2 size={16} /></Button>
            ) : null}
            {hasPermission("payments:mark-as-paid") && canPay(item) ? (
              <Button type="button" variant="ghost" className="size-8" title={`Registrar pagamento de ${item.field_agent_name}`} aria-label={`Registrar pagamento de ${item.field_agent_name}`} onClick={() => { setPayDate(""); openAction({ kind: "pay", item }); }}><CreditCard size={16} /></Button>
            ) : null}
            {hasPermission("payments:reopen") && item.status === "approved" ? (
              <Button type="button" variant="ghost" className="size-8" title={`Reabrir para edição o lançamento de ${item.field_agent_name}`} aria-label={`Reabrir para edição o lançamento de ${item.field_agent_name}`} onClick={() => { setReason(""); openAction({ kind: "reopen", item }); }}><RotateCcw size={16} /></Button>
            ) : null}
            {hasPermission("payments:cancel") && (item.status === "pending" || item.status === "approved") ? (
              <Button type="button" variant="ghost" className="size-8" title={`Cancelar lançamento de ${item.field_agent_name}`} aria-label={`Cancelar lançamento de ${item.field_agent_name}`} onClick={() => openAction({ kind: "cancel", item })}><XCircle size={16} /></Button>
            ) : null}
            {hasPermission("payments:delete") && (item.status === "pending" || item.status === "cancelled") ? (
              <Button type="button" variant="ghost" className="size-8" title={`Excluir lançamento de ${item.field_agent_name}`} aria-label={`Excluir lançamento de ${item.field_agent_name}`} onClick={() => openAction({ kind: "delete", item })}><Trash2 size={16} /></Button>
            ) : null}
          </div>
        </td>
      </tr>
  );

  const actionText = {
    approve: ["Aprovar lançamento", "Aprovar o lançamento de"],
    pay: ["Registrar pagamento", "Registrar o pagamento de"],
    cancel: ["Cancelar lançamento", "Cancelar o lançamento de"],
    reopen: ["Reabrir para edição", "Reabrir para edição o lançamento de"],
    delete: ["Excluir lançamento", "Excluir o lançamento de"],
  } as const;
  const confirmText = { approve: "Aprovar", pay: "Pagar", cancel: "Cancelar lançamento", reopen: "Reabrir", delete: "Excluir" } as const;

  return (
    <PageContainer>
      {/* Padrão do sistema anterior: título com linha fina; a explicação fica no "?". */}
      <SectionTitle
        as="h1"
        title="Remuneração por projeto"
        help={`Diárias dos inventariantes${label ? ` · ${label}` : ""}. Total = dias × diária + adicional; final = total − descontos.`}
        actions={
          <>
            {hasPermission("payments:export") ? (
              <Button type="button" variant="secondary" onClick={() => void exportList()}>
                <Download size={17} /> Exportar Excel
              </Button>
            ) : null}
            {hasPermission("payments:create") ? (
              <Button type="button" onClick={() => { save.reset(); setForm({ mode: "create" }); }}>
                <Plus size={17} /> Novo lançamento
              </Button>
            ) : null}
          </>
        }
      />
      {data ? (
        <section aria-label="Indicadores da remuneração">
          <KpiGrid>
          <Kpi group="month" tinted label="Total final" value={formatMoney(data.kpis.total_final)} hint={`${formatMoney(data.kpis.paid_final)} já pago · cancelados fora`} />
          <Kpi group="month" label="A lançar" value={data.to_launch.length} hint="Vinculados ativos sem nenhum lançamento" />
          </KpiGrid>
        </section>
      ) : null}
      <FilterPanel>
        <select
          aria-label="Filtrar por inventariante"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={filters.field_agent_id ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, field_agent_id: e.target.value ? Number(e.target.value) : undefined }))}
        >
          <option value="">Todos os inventariantes vinculados</option>
          {data?.agents.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar por UF"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={filters.state ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value || undefined }))}
        >
          <option value="">Todas as UFs</option>
          {states.map((uf) => (
            <option key={uf}>{uf}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar por situação"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={filters.status_group ?? "all"}
          onChange={(e) => setFilters((f) => ({ ...f, status_group: e.target.value as RemunerationStatusGroup }))}
        >
          <option value="all">Todas as situações</option>
          <option value="open">Em aberto (pendente e aprovado)</option>
          <option value="paid">Pago</option>
          <option value="cancelled">Cancelado</option>
        </select>
      </FilterPanel>
      {feedback ? (
        <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive-text">
          {feedback}
        </p>
      ) : null}
      {query.isLoading ? (
        <LoadingState label="Carregando remuneração" />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
      ) : data ? (
        // Lançamentos no painel com a faixa azul (padrão do sistema anterior).
        <DataPanel
          title="Lançamentos"
          titleId="remuneration-items-title"
          contentId="remuneration-items"
          count={`${data.items.length} lançamento${data.items.length === 1 ? "" : "s"}`}
          hidden={listHidden}
          onToggle={() => setListHidden(!listHidden)}
        >
          <div className="max-h-[620px] overflow-auto" role="region" aria-label="Lançamentos de remuneração" tabIndex={0}>
            <table className="data-table w-full min-w-[980px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  {["Inventariante / UF", "Período / dias", "Previsto", "Pago em", "Diária", "Adicional", "Total", "Descontos", "Final", "Situação"].map((h) => (
                    <th key={h} scope="col" className={`whitespace-nowrap border-b px-2 py-2.5 font-semibold ${MONEY_COLUMNS.has(h) ? "text-right" : ""}`}>{h}</th>
                  ))}
                  <th scope="col" className="whitespace-nowrap border-b px-2 py-2.5 font-semibold md:sticky md:right-0 md:bg-muted">Ações</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const open = !collapsed.has(group.field_agent_id);
                  return (
                    <Fragment key={`grupo-${group.field_agent_id}`}>
                      <tr className="bg-muted/40">
                        <th scope="rowgroup" className="max-w-[12rem] border-b px-2 py-2.5 text-left font-semibold">
                          <button
                            type="button"
                            className="flex items-center gap-1 text-left"
                            aria-expanded={open}
                            aria-label={`${open ? "Recolher" : "Mostrar"} pagamentos de ${group.name}`}
                            onClick={() => toggleGroup(group.field_agent_id)}
                          >
                            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            <span>
                              {group.name}
                              <span className="block text-xs font-normal text-muted-foreground">
                                UF {group.state ?? "—"} · {group.active} {group.active === 1 ? "pagamento" : "pagamentos"}
                              </span>
                            </span>
                          </button>
                        </th>
                        <td colSpan={3} className="border-b px-2 py-2.5 text-xs">
                          <span className="block">Início do trabalho: <strong>{civil(group.first_start) ?? "—"}</strong></span>
                          <span className="block">Último período até: <strong>{civil(group.last_end) ?? "—"}</strong></span>
                          <span className="block">Último pagamento: <strong>{civil(group.last_payment) ?? "—"}</strong></span>
                        </td>
                        <td colSpan={4} className="border-b px-2 py-2.5 text-right text-xs">
                          <span className="block">Pago: <strong className="numeric">{formatMoney(group.paid_amount)}</strong></span>
                          <span className="block">Em aberto: <strong className="numeric">{formatMoney(group.open_amount)}</strong></span>
                        </td>
                        <td className={`${moneyCell} font-semibold`}>{formatMoney(group.final_amount)}</td>
                        <td className="border-b px-2 py-2.5" />
                        <td className="whitespace-nowrap border-b px-2 py-2.5 md:sticky md:right-0 md:bg-muted">
                          {hasPermission("payments:create") ? (
                            <Button
                              type="button"
                              variant="soft"
                              aria-label={`Novo pagamento de ${group.name}`}
                              onClick={() => {
                                save.reset();
                                setForm({
                                  mode: "create",
                                  preset: {
                                    field_agent_id: group.field_agent_id,
                                    state: group.state,
                                    start_date: group.next_start,
                                    daily_rate: group.last_daily_rate,
                                  },
                                });
                              }}
                            >
                              <Plus size={15} /> Novo pagamento
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                      {open ? group.items.map((item) => itemRow(item)) : null}
                    </Fragment>
                  );
                })}
                {data.to_launch.map((agent) => (
                  <tr key={`a-lancar-${agent.field_agent_id}`} className="text-muted-foreground">
                    <td className="max-w-[10rem] border-b px-2 py-2.5 font-medium">
                      {agent.name}
                      <span className="block text-xs font-normal text-muted-foreground">UF {agent.state ?? "—"}</span>
                    </td>
                    <td colSpan={9} className="border-b px-2 py-2.5 italic">A lançar: vinculado ao projeto, sem nenhum lançamento.</td>
                    <td className="border-b px-2 py-2.5 md:sticky md:right-0 md:bg-card">
                      {hasPermission("payments:create") ? (
                        <Button type="button" variant="soft" onClick={() => { save.reset(); setForm({ mode: "create", preset: { field_agent_id: agent.field_agent_id, state: agent.state } }); }}>
                          Lançar
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={6} className="px-2 py-2.5">Total ({data.totals.count} lançamento(s); cancelados fora da soma)</td>
                  <td className="numeric px-2 py-2.5 text-right">{formatMoney(data.totals.total_amount)}</td>
                  <td className="numeric px-2 py-2.5 text-right">{formatMoney(data.totals.discount_amount)}</td>
                  <td className="numeric px-2 py-2.5 text-right">{formatMoney(data.totals.final_amount)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </DataPanel>
      ) : null}

      <ModalForm
        open={Boolean(form)}
        onOpenChange={(open) => !open && setForm(null)}
        title={form?.mode === "edit" ? "Editar lançamento" : "Novo lançamento"}
      >
        {form && data ? (
          <RemunerationForm
            data={data}
            initial={form.mode === "edit" ? form.item : undefined}
            preset={form.mode === "create" ? form.preset : undefined}
            busy={save.isPending}
            serverError={save.isError ? (save.error as Error).message : null}
            onSubmit={(payload) => save.mutate(payload)}
            onCancel={() => setForm(null)}
          />
        ) : null}
      </ModalForm>

      {action?.kind === "pay" || action?.kind === "reopen" ? (
        <ModalForm open onOpenChange={(open) => !open && setAction(null)} title={actionText[action.kind][0]}>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              run.mutate();
            }}
          >
            <p className="text-sm text-muted-foreground">
              {actionText[action.kind][1]} {action.item.field_agent_name} ({formatMoney(action.item.final_amount)}).
            </p>
            {action.kind === "pay" ? (
              <label className="grid gap-1 text-sm font-semibold">
                Data do pagamento (vazio = hoje)
                <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              </label>
            ) : (
              <label className="grid gap-1 text-sm font-semibold">
                Justificativa (fica no histórico)
                <Input value={reason} minLength={5} required onChange={(e) => setReason(e.target.value)} />
              </label>
            )}
            {run.isError ? <p role="alert" className="text-sm text-destructive-text">{(run.error as Error).message}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAction(null)}>Voltar</Button>
              <Button type="submit" loading={run.isPending}>{confirmText[action.kind]}</Button>
            </div>
          </form>
        </ModalForm>
      ) : (
        <ConfirmDialog
          open={Boolean(action)}
          onOpenChange={(open) => !open && setAction(null)}
          title={action ? actionText[action.kind][0] : ""}
          description={
            action
              ? `${actionText[action.kind][1]} ${action.item.field_agent_name} (${formatMoney(action.item.final_amount)})? ${statusLabel[action.item.status]} hoje.`
              : ""
          }
          variant={action?.kind === "approve" ? "primary" : "danger"}
          confirmLabel={action ? confirmText[action.kind] : "Confirmar"}
          busy={run.isPending}
          error={run.isError ? (run.error as Error).message : null}
          onConfirm={() => run.mutate()}
        />
      )}
    </PageContainer>
  );
}
