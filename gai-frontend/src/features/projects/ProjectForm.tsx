import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ExternalLink, Plus, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { useBlocker } from "react-router-dom";
import { ApiError } from "@/api/http";
import { FormField } from "@/components/base/FormField";
import { DateInput } from "@/components/base/Inputs";
import { MoneyInput } from "@/components/base/MoneyInput";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/AuthContext";
import { usePermissions } from "@/features/auth/usePermissions";
import { useQueryClient } from "@tanstack/react-query";
import { useCompanyCreated } from "@/features/companies/companyCreatedChannel";
import {
  contractMoney,
  type Contract,
} from "@/features/contracts/contractsApi";
import type {
  CreateProjectRequest,
  Project,
  ProjectOpenReason,
  ProjectType,
  ProjectUnit,
  ProjectUnitInput,
  UpdateProjectRequest,
} from "@/types/api";
import {
  CommercialContractFields,
  CommercialHeadFields,
  CommercialMoreFields,
  CommercialScopeFields,
  PartnerCommissionSelect,
} from "./ProjectCommercialFields";
import {
  useCommercialState,
  type CommercialErrors,
} from "./projectCommercialState";
import {
  contractChanged,
  contractDraftFromForm,
  contractFilled,
  type ProjectContractDraft,
} from "./projectContractDraft";
import { ProjectPartnerCommissionFields } from "./ProjectPartnerCommissionFields";
import {
  partnerDraftFromForm,
  type PartnerCommissionDraft,
} from "./projectPartnerCommission";
import { OrganizationSelect } from "./ProjectSelectors";
import { ProjectRegistrationSelect } from "./ProjectRegistrationSelect";
import { ProjectUnitsPicker } from "./ProjectUnitsPicker";
import {
  addressesToUnits,
  newAddressRow,
  type AddressRow,
} from "./projectAddresses";
import {
  projectCreateFormSchema,
  projectEditFormSchema,
  type ProjectFormValues,
} from "./projectSchemas";
import {
  formatProjectDate,
  projectOpenReasonLabels,
  projectSelectClass,
  projectTypeLabels,
} from "./projectFields";

/** Aditivo informado no cadastro ("Aditivo — 30 dias"). */
export type ProjectAmendmentDraft = {
  value_delta: string;
  dated_on: string;
  installments?: number;
};

/** O que o formulário entrega ao salvar; quem chama decide as chamadas à API. */
export type ProjectFormSubmission = {
  project: CreateProjectRequest | UpdateProjectRequest;
  /** Dados comerciais a gravar; nulo quando não há o que gravar no contrato. */
  contract: ProjectContractDraft | null;
  /** Motivo da alteração do contrato ou do aditivo (edição). */
  reason?: string;
  amendment?: ProjectAmendmentDraft | null;
  /** Criação: unidades escolhidas. Edição: conjunto final, só se mudou. */
  units?: ProjectUnitInput[];
  commission: PartnerCommissionDraft | null;
};

type ProjectFormProps = {
  mode: "create" | "edit";
  initial?: Project;
  /** Edição: contrato principal do projeto (nulo se não tem). */
  contract?: Contract | null;
  /** Edição: unidades já vinculadas. */
  units?: ProjectUnit[];
  busy?: boolean;
  onSubmit: (submission: ProjectFormSubmission) => Promise<void>;
  onCancel: () => void;
  onComplete: () => void;
};

/** Campos que ficam em "Mais detalhes": abrem sozinhos se tiverem erro ou valor. */
const detailFields: FieldPath<ProjectFormValues>[] = [
  "project_type",
  "responsible_user_id",
  "description",
  "planning_responsible_user_id",
  "planning_notes",
];
const projectFields: FieldPath<ProjectFormValues>[] = [
  "organization_id",
  "company_id",
  "name",
  "start_date",
  "end_date",
  "open_reason",
  ...detailFields,
];

export function ProjectForm({
  mode,
  initial,
  contract = null,
  units: savedUnits = [],
  busy = false,
  onSubmit,
  onCancel,
  onComplete,
}: ProjectFormProps) {
  const creating = mode === "create";
  const { user } = useAuth();
  const { isPlatformAdmin, hasPermission } = usePermissions();
  const canEditContract =
    hasPermission("contracts:read") && hasPermission("contracts:edit");
  // Dados comerciais: editáveis com permissão de contrato; na edição, quem só lê vê.
  const showCommercial =
    canEditContract || (!creating && hasPermission("contracts:read"));
  const saved = contract?.data ?? null;
  const locked = Boolean(saved && saved.status !== "draft");
  // Mesma exigência da rota de aditivos do contrato.
  const canAmend =
    canEditContract &&
    hasPermission("contracts:amend") &&
    Boolean(saved && ["active", "suspended"].includes(saved.status));
  const commercial = useCommercialState(saved);
  const [commercialErrors, setCommercialErrors] = useState<CommercialErrors>(
    {},
  );
  const [partnerError, setPartnerError] = useState<string>();
  const [reasonError, setReasonError] = useState<string>();
  const [needsReason, setNeedsReason] = useState(false);
  const [companyName, setCompanyName] = useState(initial?.company_name ?? "");
  const initialRows = useMemo(
    () =>
      savedUnits.map((unit) =>
        newAddressRow({
          company_unit_id: String(unit.company_unit_id),
          estimated_assets:
            unit.estimated_assets == null ? "" : String(unit.estimated_assets),
          label:
            unit.company_unit?.name ??
            unit.unit?.name ??
            unit.company_unit_name,
        }),
      ),
    [savedUnits],
  );
  const [addresses, setAddresses] = useState<AddressRow[]>(initialRows);
  const savedUnitIds = useMemo(
    () => new Set(savedUnits.map((unit) => unit.company_unit_id)),
    [savedUnits],
  );
  const [responsibleName, setResponsibleName] = useState(
    initial?.responsible_user_name ?? "",
  );
  const [plannerName, setPlannerName] = useState(
    initial?.planning_responsible_user_name ?? "",
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const submission = useRef<{
    contract: ProjectContractDraft | null;
    commission: PartnerCommissionDraft | null;
    amendment: ProjectAmendmentDraft | null;
  } | null>(null);
  const done = useRef(false),
    sending = useRef(false);
  const [touched, setTouched] = useState(false);
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(
      creating ? projectCreateFormSchema : projectEditFormSchema,
    ),
    defaultValues: {
      organization_id: initial ? String(initial.organization_id) : "",
      company_id: initial?.company_id ? String(initial.company_id) : "",
      name: initial?.name ?? "",
      project_type: initial?.project_type ?? "",
      description: initial?.description ?? "",
      start_date: initial?.start_date ?? "",
      end_date: initial?.end_date ?? "",
      open_reason: initial?.open_reason ?? "",
      responsible_user_id: initial?.responsible_user_id
        ? String(initial.responsible_user_id)
        : "",
      planning_responsible_user_id: initial?.planning_responsible_user_id
        ? String(initial.planning_responsible_user_id)
        : "",
      planning_notes: initial?.planning_notes ?? "",
    },
  });
  const organizationId = isPlatformAdmin
    ? toId(form.watch("organization_id"))
    : undefined;
  // Unidades escolhidas na criação; trocar a empresa limpa a escolha.
  const companyId = toId(form.watch("company_id"));
  const firstCompany = useRef(companyId);
  useEffect(() => {
    if (!creating || companyId === firstCompany.current) return;
    firstCompany.current = companyId;
    setAddresses([]);
  }, [companyId, creating]);
  const queryClient = useQueryClient();
  // Empresa cadastrada pelo atalho "Nova empresa" (outra aba): atualiza a lista e
  // já a deixa selecionada, desde que seja da organização deste cadastro.
  useCompanyCreated((company) => {
    if (!creating) return;
    if (organizationId && company.organization_id !== organizationId) return;
    void queryClient.invalidateQueries({ queryKey: ["projects", "options"] });
    form.setValue("company_id", String(company.id), {
      shouldDirty: true,
      shouldValidate: true,
    });
    setCompanyName(company.name);
  });
  const disabled = busy || form.formState.isSubmitting;
  const dirty = form.formState.isDirty || touched;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !done.current &&
      (dirty || sending.current) &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!done.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** Na edição, o motivo aparece assim que o contrato muda ou há aditivo. */
  function refreshReason() {
    if (creating || !saved || !formRef.current) return;
    const draft = contractDraftFromForm(formRef.current);
    const values = new FormData(formRef.current);
    setNeedsReason(
      (canEditContract && contractChanged(draft, saved)) ||
        Boolean(String(values.get("amendment_value") ?? "").trim()),
    );
  }

  /** Lê e valida o que não é controlado pelo react-hook-form. */
  function readUncontrolled(target: HTMLFormElement) {
    const errors: CommercialErrors = {};
    let contractDraft: ProjectContractDraft | null = null;
    const values = new FormData(target);
    const amendmentValue = String(values.get("amendment_value") ?? "").trim();
    if (canEditContract) {
      const draft = contractDraftFromForm(target);
      // O aditivo é lançado no contrato informado: ele vai junto mesmo sem
      // alteração (o servidor não cria versão quando nada mudou).
      const send = creating
        ? true
        : saved
          ? contractChanged(draft, saved) ||
            (canAmend && Boolean(amendmentValue))
          : contractFilled(draft);
      if (send) {
        if (!draft.year || draft.year < 2010 || draft.year > 2100)
          errors.year = "Informe o ano (2010 a 2100).";
        if (!draft.segment) errors.segment = "Informe o segmento.";
        if (!draft.original_value)
          errors.original_value = "Informe o valor do contrato.";
        if (
          draft.budgeted_months != null &&
          (!Number.isInteger(draft.budgeted_months) ||
            draft.budgeted_months < 1 ||
            draft.budgeted_months > 120)
        )
          errors.budgeted_months = "Informe de 1 a 120 meses.";
        contractDraft = draft;
      }
    }
    let commission: PartnerCommissionDraft | null = null;
    let partnerProblem: string | undefined;
    if (commercial.partner === "yes") {
      commission = partnerDraftFromForm(target);
      if (commission && commission.name.length < 2)
        partnerProblem = "Informe o nome do parceiro.";
      if (
        commission?.percent &&
        !/^\d{1,3}(\.\d{1,2})?$/.test(commission.percent)
      )
        partnerProblem = "% Comissão inválida. Use, por exemplo, 5,00.";
    }
    let amendment: ProjectAmendmentDraft | null = null;
    let reasonProblem: string | undefined;
    if (canAmend && amendmentValue) {
      const installments = Number(values.get("amendment_installments") || 1);
      amendment = {
        value_delta: amendmentValue,
        dated_on:
          String(values.get("amendment_dated_on") ?? "") ||
          new Date().toISOString().slice(0, 10),
        installments,
      };
    }
    if (!creating && saved && (amendment || (contractDraft && saved))) {
      const reason = reasonRef.current?.value.trim() ?? "";
      if (reason.length < 5)
        reasonProblem = "Informe o motivo da alteração (mínimo 5 caracteres).";
    }
    setCommercialErrors(errors);
    setPartnerError(partnerProblem);
    setReasonError(reasonProblem);
    const vigencia =
      contractDraft?.starts_on &&
      contractDraft.ends_on &&
      contractDraft.ends_on < contractDraft.starts_on;
    const ok = !Object.keys(errors).length && !partnerProblem && !reasonProblem;
    return {
      ok: ok && !vigencia,
      vigencia: Boolean(vigencia),
      contract: contractDraft,
      commission,
      amendment,
    };
  }

  const submit = form.handleSubmit(
    async (data) => {
      if (sending.current || !submission.current) return;
      sending.current = true;
      form.clearErrors("root");
      try {
        const fields = {
          name: data.name,
          project_type: (data.project_type || null) as ProjectType | null,
          description: data.description || null,
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          open_reason: (data.open_reason || null) as ProjectOpenReason | null,
          responsible_user_id: toId(data.responsible_user_id) ?? null,
          planning_responsible_user_id:
            toId(data.planning_responsible_user_id) ?? null,
          planning_notes: data.planning_notes || null,
        };
        const chosenUnits = addressesToUnits(addresses);
        const unitsChanged =
          JSON.stringify(sortUnits(chosenUnits)) !==
          JSON.stringify(sortUnits(addressesToUnits(initialRows)));
        const payload: CreateProjectRequest | UpdateProjectRequest = creating
          ? {
              ...fields,
              ...(isPlatformAdmin ? { organization_id: organizationId } : {}),
              company_id: toId(data.company_id)!,
            }
          : { ...fields, expected_updated_at: initial?.updated_at };
        await onSubmit({
          project: payload,
          contract: submission.current.contract,
          amendment: submission.current.amendment,
          reason: reasonRef.current?.value.trim() || undefined,
          units: creating
            ? chosenUnits.length
              ? chosenUnits
              : undefined
            : unitsChanged
              ? chosenUnits
              : undefined,
          commission: submission.current.commission,
        });
        done.current = true;
        onComplete();
      } catch (error) {
        if (error instanceof ApiError) {
          for (const detail of Array.isArray(error.details)
            ? error.details
            : []) {
            const field = detail.field.replace(/^project\./, "");
            if (isProjectField(field)) {
              form.setError(field, { message: detail.message });
              if (detailFields.includes(field)) setMoreOpen(true);
            }
          }
        }
        form.setError("root", {
          message:
            error instanceof Error
              ? error.message
              : "Não foi possível salvar o projeto. Tente novamente.",
        });
      } finally {
        sending.current = false;
      }
    },
    (errors) => {
      if (detailFields.some((key) => key in errors)) setMoreOpen(true);
    },
  );

  const projectFinished = Boolean(initial?.finished_at);
  const launchedBy = creating
    ? user?.full_name || user?.login || ""
    : initial?.created_by_name || "Não identificado";
  const currentValue =
    saved && saved.current_value !== saved.original_value
      ? contractMoney(saved.current_value, saved.currency)
      : null;

  return (
    <>
      <form
        ref={formRef}
        className="grid min-w-0 gap-6"
        noValidate
        aria-label={creating ? "Novo projeto" : "Editar projeto"}
        onChange={() => {
          setTouched(true);
          // Depois do render: o valor em reais só chega ao campo oculto no próximo ciclo.
          window.setTimeout(refreshReason, 0);
        }}
        onSubmit={(event) => {
          if (creating && isPlatformAdmin && !organizationId) {
            // A organização só é exigida do administrador da plataforma.
            event.preventDefault();
            void form.trigger().then(() =>
              form.setError("organization_id", {
                message: "Selecione a organização",
              }),
            );
            return;
          }
          // Lido no clique: durante o envio os campos ficam desabilitados e saem do FormData.
          const extra = readUncontrolled(event.currentTarget);
          if (!extra.ok) {
            event.preventDefault();
            // A validação dos demais campos limpa o erro geral: ele vem depois.
            void form.trigger().then(() =>
              form.setError("root", {
                message: extra.vigencia
                  ? "O fim da vigência do contrato não pode ser anterior ao início."
                  : "Revise os campos destacados.",
              }),
            );
            return;
          }
          submission.current = extra;
          void submit(event);
        }}
      >
        <fieldset
          disabled={disabled}
          className="grid min-w-0 gap-5 md:grid-cols-2"
        >
          {creating && isPlatformAdmin ? (
            <Full>
              <Controller
                control={form.control}
                name="organization_id"
                render={({ field, fieldState }) => (
                  <FormField
                    label="Organização"
                    error={fieldState.error?.message}
                  >
                    <OrganizationSelect
                      value={field.value}
                      onChange={(value) => {
                        field.onChange(value);
                        form.setValue("company_id", "", { shouldDirty: true });
                        form.setValue("responsible_user_id", "");
                        form.setValue("planning_responsible_user_id", "");
                        setCompanyName("");
                        setResponsibleName("");
                        setPlannerName("");
                      }}
                      required
                    />
                  </FormField>
                )}
              />
            </Full>
          ) : null}

          {/* 1. Nome do projeto */}
          <Full>
            <FormField
              label="Nome do projeto"
              error={form.formState.errors.name?.message}
            >
              <Input
                required
                maxLength={255}
                placeholder="Ex.: EMPRESA XYZ"
                {...form.register("name")}
              />
            </FormField>
          </Full>

          {/* 2. Empresa */}
          <Full>
            {creating ? (
              <div className="grid gap-1.5">
                <Controller
                  control={form.control}
                  name="company_id"
                  render={({ field, fieldState }) => (
                    <FormField
                      label="Empresa"
                      error={fieldState.error?.message}
                    >
                      <ProjectRegistrationSelect
                        key={`company-${organizationId ?? "session"}`}
                        resource="companies"
                        purpose="create"
                        label="Empresa"
                        organizationId={organizationId}
                        value={field.value}
                        onChange={field.onChange}
                        onLabelChange={setCompanyName}
                        initialLabel={companyName}
                        disabled={isPlatformAdmin && !organizationId}
                        required
                      />
                    </FormField>
                  )}
                />
                {hasPermission("companies:create") ? (
                  <a
                    href="/app/companies/new"
                    target="_blank"
                    // Com opener a nova aba herda a sessão (sessionStorage);
                    // é uma tela do próprio GAI.
                    rel="opener"
                    className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                  >
                    <Plus size={12} /> Nova empresa
                    <ExternalLink size={12} aria-hidden />
                    <span className="sr-only">(abre em nova aba)</span>
                  </a>
                ) : null}
              </div>
            ) : (
              <FormField label="Empresa" hint="Não muda depois de criado.">
                <Input
                  value={
                    initial?.company_name || "Empresa vinculada ao projeto"
                  }
                  readOnly
                  tabIndex={-1}
                />
              </FormField>
            )}
          </Full>

          {/* 3 a 7. Ano, Segmento, UF, Tipo e Origem */}
          {showCommercial ? (
            <Commercial disabled={!canEditContract}>
              <CommercialHeadFields
                initial={saved}
                state={commercial}
                errors={commercialErrors}
                required={creating || Boolean(saved)}
                organizationId={organizationId}
                creating={creating}
              />
              {/* 8. Comissão parceiro */}
              <PartnerCommissionSelect initial={saved} state={commercial} />
              {commercial.partner === "yes" ? (
                <ProjectPartnerCommissionFields
                  projectId={initial?.id}
                  error={partnerError}
                />
              ) : null}
              {/* 9 a 11. Local da vistoria, Data e Valor do contrato */}
              <CommercialContractFields
                initial={saved}
                state={commercial}
                errors={commercialErrors}
                required={creating || Boolean(saved)}
                locked={locked}
              />
            </Commercial>
          ) : null}

          {/* 12 e 13. Início e fim do inventário */}
          <FormField
            label="Início do inventário"
            optional
            error={form.formState.errors.start_date?.message}
          >
            <DateInput {...form.register("start_date")} />
          </FormField>
          <FormField
            label="Fim do inventário"
            optional
            error={form.formState.errors.end_date?.message}
          >
            <DateInput {...form.register("end_date")} />
          </FormField>

          {/* 14 e 15. Data de conclusão e Motivo (se em aberto) */}
          <FormField
            label="Data de conclusão"
            hint="Preenchida ao finalizar o projeto."
          >
            <Input
              value={
                initial?.finished_at
                  ? formatProjectDate(initial.finished_at)
                  : ""
              }
              placeholder="Em aberto"
              readOnly
              tabIndex={-1}
            />
          </FormField>
          <FormField
            label="Motivo (se em aberto)"
            optional
            error={form.formState.errors.open_reason?.message}
          >
            <select
              className={projectSelectClass}
              disabled={projectFinished}
              {...form.register("open_reason")}
            >
              <option value="">Não informado</option>
              {Object.entries(projectOpenReasonLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>

          {/* 16 a 21. Itens, custo por placa, despesas, plaqueta, pagamento e serviços */}
          {showCommercial ? (
            <Commercial disabled={!canEditContract}>
              <CommercialScopeFields initial={saved} state={commercial} />
            </Commercial>
          ) : null}

          {/* 22. Endereços */}
          <ProjectUnitsPicker
            companyId={companyId ?? initial?.company_id ?? undefined}
            value={addresses}
            onChange={(rows) => {
              setAddresses(rows);
              setTouched(true);
            }}
            savedIds={savedUnitIds}
          />

          {/* 23. Responsável pelo lançamento */}
          <Full>
            <FormField
              label="Responsável pelo lançamento"
              hint={
                creating
                  ? "Registrado automaticamente com o seu usuário."
                  : "Quem cadastrou o projeto."
              }
            >
              <Input value={launchedBy} readOnly tabIndex={-1} />
            </FormField>
          </Full>

          {/* 24. Aditivo — 30 dias */}
          {showCommercial ? (
            <Full>
              <section
                aria-labelledby="project-amendment-heading"
                className="grid gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"
              >
                <h3
                  id="project-amendment-heading"
                  className="text-[0.71875rem] font-bold uppercase tracking-[0.06em] text-amber-700 dark:text-amber-300"
                >
                  Aditivo — 30 dias
                </h3>
                {canAmend ? (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField
                      label="Valor adicional (R$)"
                      optional
                      hint={
                        currentValue
                          ? `Soma ao valor do contrato. Vigente: ${currentValue}.`
                          : "Soma ao valor do contrato."
                      }
                    >
                      <MoneyInput
                        className={projectSelectClass}
                        name="amendment_value"
                        placeholder="R$ 0,00"
                        negative
                      />
                    </FormField>
                    <FormField label="Data do lançamento do adicional" optional>
                      <input
                        type="date"
                        className={projectSelectClass}
                        name="amendment_dated_on"
                        max={new Date().toISOString().slice(0, 10)}
                      />
                    </FormField>
                    <FormField
                      label="Parcelas do adicional"
                      optional
                      hint="1ª em 30 dias."
                    >
                      <input
                        type="number"
                        min="1"
                        max="24"
                        step="1"
                        placeholder="Ex.: 1"
                        className={projectSelectClass}
                        name="amendment_installments"
                      />
                    </FormField>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {creating
                      ? "O aditivo é registrado depois que o contrato estiver ativo, na edição do projeto."
                      : saved
                        ? "Aditivo só com contrato ativo ou suspenso e permissão para registrar aditivos."
                        : "Informe os dados comerciais para criar o contrato; o aditivo vem depois."}
                  </p>
                )}
              </section>
            </Full>
          ) : null}

          {/* Motivo exigido pelo GAI para versionar o contrato */}
          {!creating && saved && needsReason ? (
            <Full>
              <FormField label="Motivo da alteração" error={reasonError}>
                <textarea
                  ref={reasonRef}
                  className={`${projectSelectClass} min-h-20`}
                  minLength={5}
                  maxLength={2000}
                  required
                  placeholder="Ex.: correção do segmento informado pelo cliente"
                />
              </FormField>
            </Full>
          ) : null}

          {/* Campos que só o GAI tem */}
          <Full>
            <Section
              title="Mais detalhes"
              hint="Tipo, responsáveis, descrição e dados do contrato"
              open={moreOpen}
              onToggle={() => setMoreOpen((value) => !value)}
            >
              <FormField
                label="Tipo de projeto"
                optional
                error={form.formState.errors.project_type?.message}
              >
                <select
                  className={projectSelectClass}
                  {...form.register("project_type")}
                >
                  <option value="">Não definido</option>
                  {Object.entries(projectTypeLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </FormField>
              <Controller
                control={form.control}
                name="responsible_user_id"
                render={({ field, fieldState }) => (
                  <FormField
                    label="Responsável pelo projeto"
                    optional
                    error={fieldState.error?.message}
                  >
                    <ProjectRegistrationSelect
                      resource="users"
                      purpose={mode}
                      organizationId={organizationId}
                      label="Responsável pelo projeto"
                      value={field.value}
                      onChange={field.onChange}
                      initialLabel={responsibleName}
                      onLabelChange={setResponsibleName}
                    />
                  </FormField>
                )}
              />
              <Controller
                control={form.control}
                name="planning_responsible_user_id"
                render={({ field, fieldState }) => (
                  <FormField
                    label="Responsável pelo planejamento"
                    optional
                    error={fieldState.error?.message}
                  >
                    <ProjectRegistrationSelect
                      resource="users"
                      purpose={mode}
                      organizationId={organizationId}
                      label="Responsável pelo planejamento"
                      value={field.value}
                      onChange={field.onChange}
                      initialLabel={plannerName}
                      onLabelChange={setPlannerName}
                    />
                  </FormField>
                )}
              />
              <div className="hidden md:block" />
              <Full>
                <FormField
                  label="Descrição"
                  optional
                  error={form.formState.errors.description?.message}
                >
                  <textarea
                    className={`${projectSelectClass} min-h-20`}
                    maxLength={5000}
                    {...form.register("description")}
                  />
                </FormField>
              </Full>
              <Full>
                <FormField
                  label="Observações de planejamento"
                  optional
                  error={form.formState.errors.planning_notes?.message}
                >
                  <textarea
                    className={`${projectSelectClass} min-h-20`}
                    maxLength={5000}
                    {...form.register("planning_notes")}
                  />
                </FormField>
              </Full>
              {showCommercial ? (
                <Commercial disabled={!canEditContract}>
                  <CommercialMoreFields
                    initial={saved}
                    errors={commercialErrors}
                    locked={locked}
                    creating={creating || !saved}
                  />
                </Commercial>
              ) : null}
            </Section>
          </Full>
        </fieldset>
        {form.formState.errors.root?.message ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          >
            {form.formState.errors.root.message}
          </p>
        ) : null}
        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-popover/95 px-1 py-4 backdrop-blur">
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={onCancel}
          >
            Cancelar
          </Button>
          <Button type="submit" loading={disabled}>
            <Save size={16} aria-hidden="true" />
            {creating ? "Criar projeto" : "Salvar alterações"}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
        title="Descartar alterações?"
        description="Os dados ainda não foram salvos. Deseja sair do cadastro e descartar as alterações?"
        busy={disabled}
        confirmLabel="Descartar"
        onConfirm={() => {
          if (blocker.state === "blocked") blocker.proceed();
        }}
      />
    </>
  );
}

const Full = ({ children }: { children: ReactNode }) => (
  <div className="min-w-0 md:col-span-2">{children}</div>
);

/**
 * Agrupa campos comerciais na mesma grade do formulário. Sem permissão de
 * editar contratos, os campos aparecem só para leitura e não são enviados.
 */
function Commercial({
  disabled,
  children,
}: {
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset
      disabled={disabled}
      className="contents"
      aria-label="Dados comerciais"
    >
      {children}
    </fieldset>
  );
}

/** Bloco recolhível. O conteúdo fica montado (só escondido) para manter os valores. */
function Section({
  title,
  hint,
  open,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/60">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown
          size={17}
          aria-hidden="true"
          className={`shrink-0 transition ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        hidden={!open}
        className="grid gap-5 border-t border-border/60 p-4 md:grid-cols-2"
      >
        {children}
      </div>
    </div>
  );
}

function sortUnits(units: ProjectUnitInput[]) {
  return [...units].sort((a, b) => a.company_unit_id - b.company_unit_id);
}
function isProjectField(value: string): value is keyof ProjectFormValues {
  return projectFields.includes(value as FieldPath<ProjectFormValues>);
}
function toId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
