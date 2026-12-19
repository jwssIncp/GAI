import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ExternalLink, Plus, Save, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { useBlocker } from "react-router-dom";
import { ApiError } from "@/api/http";
import { FormField } from "@/components/base/FormField";
import { DateInput } from "@/components/base/Inputs";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/features/auth/usePermissions";
import { useQueryClient } from "@tanstack/react-query";
import { useCompanyCreated } from "@/features/companies/companyCreatedChannel";
import type {
  CreateProjectRequest,
  Project,
  ProjectType,
  UpdateProjectRequest,
} from "@/types/api";
import { ProjectCommercialFields } from "./ProjectCommercialFields";
import { ProjectContractSummary } from "./ProjectContractSummary";
import {
  contractDraftFromForm,
  type ProjectContractDraft,
} from "./projectContractDraft";
import { OrganizationSelect } from "./ProjectSelectors";
import { ProjectRegistrationSelect } from "./ProjectRegistrationSelect";
import { ProjectUnitsPicker } from "./ProjectUnitsPicker";
import {
  projectCreateFormSchema,
  projectEditFormSchema,
  type ProjectFormValues,
} from "./projectSchemas";
import { projectSelectClass, projectTypeLabels } from "./projectFields";

type ProjectFormProps = {
  mode: "create" | "edit";
  initial?: Project;
  busy?: boolean;
  /** `contract` só vem na criação, quando os dados comerciais foram abertos. */
  onSubmit: (
    payload: CreateProjectRequest | UpdateProjectRequest,
    contract: ProjectContractDraft | null,
  ) => Promise<void>;
  onCancel: () => void;
  onComplete: () => void;
};
/** Campos que ficam em "Mais detalhes": abrem sozinhos se tiverem erro ou valor. */
const detailFields: FieldPath<ProjectFormValues>[] = [
  "description",
  "planning_responsible_user_id",
  "planning_notes",
];
const projectFields: FieldPath<ProjectFormValues>[] = [
  "organization_id",
  "company_id",
  "name",
  "project_type",
  "start_date",
  "end_date",
  "responsible_user_id",
  ...detailFields,
];

export function ProjectForm({
  mode,
  initial,
  busy = false,
  onSubmit,
  onCancel,
  onComplete,
}: ProjectFormProps) {
  const { isPlatformAdmin, hasPermission } = usePermissions();
  const [companyName, setCompanyName] = useState(initial?.company_name ?? "");
  const [unitIds, setUnitIds] = useState<number[]>([]);
  const [responsibleName, setResponsibleName] = useState(
    initial?.responsible_user_name ?? "",
  );
  const [plannerName, setPlannerName] = useState(
    initial?.planning_responsible_user_name ?? "",
  );
  const [moreOpen, setMoreOpen] = useState(
    Boolean(
      initial?.description ||
      initial?.planning_responsible_user_id ||
      initial?.planning_notes,
    ),
  );
  const canAddContract =
    mode === "create" &&
    hasPermission("contracts:read") &&
    hasPermission("contracts:edit");
  const [withContract, setWithContract] = useState(false);
  const draft = useRef<ProjectContractDraft | null>(null);
  const saved = useRef(false),
    sending = useRef(false);
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(
      mode === "create" ? projectCreateFormSchema : projectEditFormSchema,
    ),
    defaultValues: {
      organization_id: initial ? String(initial.organization_id) : "",
      company_id: initial?.company_id ? String(initial.company_id) : "",
      name: initial?.name ?? "",
      project_type: initial?.project_type ?? "",
      description: initial?.description ?? "",
      start_date: initial?.start_date ?? "",
      end_date: initial?.end_date ?? "",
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
  useEffect(() => setUnitIds([]), [companyId]);
  const queryClient = useQueryClient();
  // Empresa cadastrada pelo atalho "Nova empresa" (outra aba): atualiza a lista e
  // já a deixa selecionada, desde que seja da organização deste cadastro.
  useCompanyCreated((company) => {
    if (mode !== "create") return;
    if (organizationId && company.organization_id !== organizationId) return;
    void queryClient.invalidateQueries({ queryKey: ["projects", "options"] });
    form.setValue("company_id", String(company.id), {
      shouldDirty: true,
      shouldValidate: true,
    });
    setCompanyName(company.name);
  });
  const disabled = busy || form.formState.isSubmitting;
  const dirty = form.formState.isDirty || withContract;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !saved.current &&
      (dirty || sending.current) &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!saved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const submit = form.handleSubmit(
    async (data) => {
      if (sending.current) return;
      sending.current = true;
      form.clearErrors("root");
      try {
        const fields = {
          name: data.name,
          project_type: (data.project_type || null) as ProjectType | null,
          description: data.description || null,
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          responsible_user_id: toId(data.responsible_user_id) ?? null,
          planning_responsible_user_id:
            toId(data.planning_responsible_user_id) ?? null,
          planning_notes: data.planning_notes || null,
        };
        const payload: CreateProjectRequest | UpdateProjectRequest =
          mode === "create"
            ? {
                ...fields,
                ...(isPlatformAdmin ? { organization_id: organizationId } : {}),
                company_id: toId(data.company_id)!,
                ...(unitIds.length ? { unit_ids: unitIds } : {}),
              }
            : { ...fields, expected_updated_at: initial?.updated_at };
        const contract = withContract ? draft.current : null;
        if (
          contract?.starts_on &&
          contract.ends_on &&
          contract.ends_on < contract.starts_on
        ) {
          form.setError("root", {
            message:
              "O fim da vigência do contrato não pode ser anterior ao início.",
          });
          return;
        }
        await onSubmit(payload, contract);
        saved.current = true;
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

  return (
    <>
      <form
        className="grid min-w-0 gap-6"
        noValidate
        aria-label={mode === "create" ? "Novo projeto" : "Editar projeto"}
        onSubmit={(event) => {
          if (mode === "create" && isPlatformAdmin && !organizationId) {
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
          draft.current = withContract
            ? contractDraftFromForm(event.currentTarget)
            : null;
          void submit(event);
        }}
      >
        <fieldset disabled={disabled} className="grid min-w-0 gap-5">
          {mode === "create" && isPlatformAdmin ? (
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
          ) : null}
          {mode === "create" ? (
            <Controller
              control={form.control}
              name="company_id"
              render={({ field, fieldState }) => (
                <FormField
                  label="Empresa contratante"
                  error={fieldState.error?.message}
                >
                  <ProjectRegistrationSelect
                    key={`company-${organizationId ?? "session"}`}
                    resource="companies"
                    purpose="create"
                    label="Empresa contratante"
                    organizationId={organizationId}
                    value={field.value}
                    onChange={field.onChange}
                    onLabelChange={setCompanyName}
                    initialLabel={companyName}
                    disabled={isPlatformAdmin && !organizationId}
                    required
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
                </FormField>
              )}
            />
          ) : (
            <p className="text-sm">
              <span className="font-semibold">Empresa contratante: </span>
              {initial?.company_name || "Empresa vinculada ao projeto"}
              <span className="text-muted-foreground">
                {" "}
                · não muda depois de criado
              </span>
            </p>
          )}
          {mode === "create" ? (
            <ProjectUnitsPicker
              companyId={companyId}
              value={unitIds}
              onChange={setUnitIds}
            />
          ) : null}
          <FormField
            label="Nome do projeto"
            error={form.formState.errors.name?.message}
          >
            <Input required maxLength={255} {...form.register("name")} />
          </FormField>
          <div className="grid gap-5 md:grid-cols-2">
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
            <FormField
              label="Início previsto"
              optional
              error={form.formState.errors.start_date?.message}
            >
              <DateInput {...form.register("start_date")} />
            </FormField>
            <FormField
              label="Término previsto"
              optional
              error={form.formState.errors.end_date?.message}
            >
              <DateInput {...form.register("end_date")} />
            </FormField>
          </div>

          <Section
            title="Mais detalhes"
            hint="Descrição e planejamento"
            open={moreOpen}
            onToggle={() => setMoreOpen((value) => !value)}
          >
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
          </Section>

          {canAddContract ? (
            withContract ? (
              <section
                aria-labelledby="project-commercial-heading"
                className="grid gap-4 rounded-xl border border-border/60 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 id="project-commercial-heading" className="font-semibold">
                    Dados comerciais
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setWithContract(false)}
                  >
                    <X size={15} aria-hidden="true" />
                    Remover
                  </Button>
                </div>
                <ProjectCommercialFields organizationId={organizationId} />
              </section>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="justify-self-start"
                onClick={() => setWithContract(true)}
              >
                <Plus size={16} aria-hidden="true" />
                Adicionar dados comerciais
              </Button>
            )
          ) : null}
          {mode === "edit" && initial && hasPermission("contracts:read") ? (
            <section
              aria-labelledby="project-commercial-heading"
              className="grid gap-4 rounded-xl border border-border/60 p-4"
            >
              <h3 id="project-commercial-heading" className="font-semibold">
                Dados comerciais
              </h3>
              <ProjectContractSummary projectId={initial.id} />
            </section>
          ) : null}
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
            {mode === "create" ? "Criar projeto" : "Salvar alterações"}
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
  children: React.ReactNode;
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
      <div hidden={!open} className="grid gap-5 border-t border-border/60 p-4">
        {children}
      </div>
    </div>
  );
}
function isProjectField(value: string): value is keyof ProjectFormValues {
  return projectFields.includes(value as FieldPath<ProjectFormValues>);
}
function toId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
