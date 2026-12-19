import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { SearchInput } from "@/components/base/SearchInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/utils/cn";
import type { ProjectStatus, ProjectType } from "@/types/api";
import {
  clientSectorLabel,
  type ClientSector,
} from "@/features/contracts/contractsApi";
import { projectServiceOptions } from "./projectContractDraft";
import { projectTypeLabels, projectSelectClass } from "./projectFields";
import { projectStatuses } from "./projectSchemas";
import {
  allStates,
  commercialUrlKeys,
  monthNames,
  periodCut,
  usePainelFilterOptions,
  type PeriodCut,
} from "./painelFilters";

type Update = (values: Record<string, string | number | undefined>) => void;

/** Campo com rótulo pequeno em cima (padrão do sistema anterior). */
function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1", className)}>
      <label
        htmlFor={htmlFor}
        className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

const cuts: PeriodCut[] = ["prev", "today", "3m"];
/** Filtros que ficam em "Mais filtros" (contam para abrir a seção e no indicador). */
const moreKeys = [
  "segment",
  "contract_state",
  "client_sector",
  "service",
  "contract_from",
  "contract_to",
  "assets_min",
  "assets_max",
  "project_type",
  "company_id",
];
const resetKeys = [
  "search",
  "status",
  "company_id",
  "project_type",
  ...commercialUrlKeys,
];

/**
 * Filtros do Painel Geral, acima dos indicadores e do dashboard, com os mesmos filtros do
 * sistema anterior: Ano, Mês, Segmento, UF, Data do contrato, Status, Serviços e
 * conformidade, Quantidade de itens, Busca e os atalhos de período ("Até dd/mm", "Até
 * data atual", "Últimos 3 meses"). Os mais usados ficam à vista; o resto em "Mais
 * filtros", que abre sozinho quando algum deles está em uso. Tudo fica no endereço.
 * Os filtros pelo contrato só aparecem para quem vê os indicadores comerciais.
 */
export function PainelFilterBar({
  params,
  update,
  commercial,
  optionsAvailable,
  organizationField,
  companyField,
  sortField,
}: {
  params: URLSearchParams;
  update: Update;
  /** Pode filtrar pelos dados do contrato (`commercial-indicators:read`). */
  commercial: boolean;
  /** Pode ler as opções da organização (anos, segmentos e UFs dos contratos). */
  optionsAvailable: boolean;
  organizationField?: ReactNode;
  companyField?: ReactNode;
  sortField: ReactNode;
}) {
  const id = useId();
  const options = usePainelFilterOptions(commercial && optionsAvailable);
  const currentYear = new Date().getFullYear();
  const years = options.data?.years.length
    ? options.data.years
    : Array.from({ length: currentYear - 2014 }, (_, i) => currentYear - i);
  const states = options.data?.states.length ? options.data.states : allStates;
  const value = (key: string) => params.get(key) ?? "";
  const set = (key: string, next: string | undefined) =>
    update({ [key]: next || undefined, page: 1 });
  const moreActive = moreKeys.filter((key) => value(key)).length;
  const [open, setOpen] = useState(moreActive > 0);
  const active = resetKeys.filter((key) => value(key)).length;
  const services = value("service")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const toggleService = (service: string) => {
    const next = services.includes(service)
      ? services.filter((item) => item !== service)
      : [...services, service];
    set("service", next.join(","));
  };
  const cut = value("corte") as PeriodCut | "";
  return (
    <section
      aria-label="Filtros do Painel Geral"
      className="grid gap-3 rounded-lg border border-border bg-card px-4 py-3 sm:px-[18px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.71875rem] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
          Filtros
        </span>
        {active ? (
          <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
            {active} em uso
          </span>
        ) : null}
        <span className="flex-1" />
        {active ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              update({
                ...Object.fromEntries(resetKeys.map((key) => [key, undefined])),
                page: 1,
              })
            }
          >
            <X size={14} aria-hidden />
            Limpar filtros
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <Field
          label="Buscar"
          htmlFor={`${id}-search`}
          className="sm:col-span-2"
        >
          <SearchInput
            id={`${id}-search`}
            value={value("search")}
            onChange={(next) => set("search", next)}
            placeholder="Buscar nome, código ou descrição"
          />
        </Field>
        <Field label="Status" htmlFor={`${id}-status`}>
          <select
            id={`${id}-status`}
            className={projectSelectClass}
            aria-label="Filtrar projeto por status"
            value={value("status")}
            onChange={(event) => set("status", event.target.value)}
          >
            <option value="">Todos</option>
            {projectStatuses.map((status: ProjectStatus) => (
              <option key={status} value={status}>
                {statusText[status]}
              </option>
            ))}
          </select>
        </Field>
        {organizationField}
        {commercial ? (
          <>
            <Field label="Ano do contrato" htmlFor={`${id}-year`}>
              <select
                id={`${id}-year`}
                className={projectSelectClass}
                value={value("contract_year")}
                onChange={(event) => set("contract_year", event.target.value)}
              >
                <option value="">Todos</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Mês do contrato" htmlFor={`${id}-month`}>
              <select
                id={`${id}-month`}
                className={projectSelectClass}
                value={value("contract_month")}
                onChange={(event) => set("contract_month", event.target.value)}
              >
                <option value="">Todos</option>
                {monthNames.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {commercial ? (
          <div
            role="group"
            aria-label="Período do contrato em todos os anos"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="mr-1 text-xs text-muted-foreground">Período:</span>
            {cuts.map((item) => {
              const window = periodCut(item);
              const pressed = cut === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={pressed}
                  title={window.hint || undefined}
                  onClick={() => set("corte", pressed ? undefined : item)}
                  className={cn(
                    "min-h-8 rounded-full border px-3 text-xs font-semibold transition-colors",
                    pressed
                      ? "border-steel bg-steel text-white"
                      : "border-input text-foreground/80 hover:bg-primary-subtle",
                  )}
                >
                  {window.label}
                </button>
              );
            })}
          </div>
        ) : null}
        <span className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-expanded={open}
          aria-controls={`${id}-more`}
          onClick={() => setOpen((current) => !current)}
        >
          <SlidersHorizontal size={14} aria-hidden />
          Mais filtros{moreActive ? ` (${moreActive})` : ""}
          <ChevronDown
            size={14}
            aria-hidden
            className={cn("transition-transform", open && "rotate-180")}
          />
        </Button>
      </div>
      {open ? (
        <div
          id={`${id}-more`}
          className="grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6"
        >
          {commercial ? (
            <>
              <Field label="Segmento" htmlFor={`${id}-segment`}>
                {options.data?.segments.length ? (
                  <select
                    id={`${id}-segment`}
                    className={projectSelectClass}
                    value={value("segment")}
                    onChange={(event) => set("segment", event.target.value)}
                  >
                    <option value="">Todos</option>
                    {options.data.segments.map((segment) => (
                      <option key={segment} value={segment}>
                        {segment}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={`${id}-segment`}
                    value={value("segment")}
                    onChange={(event) => set("segment", event.target.value)}
                    placeholder="Todos"
                  />
                )}
              </Field>
              <Field label="UF" htmlFor={`${id}-state`}>
                <select
                  id={`${id}-state`}
                  className={projectSelectClass}
                  value={value("contract_state")}
                  onChange={(event) =>
                    set("contract_state", event.target.value)
                  }
                >
                  <option value="">Todas</option>
                  {states.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Natureza do cliente" htmlFor={`${id}-sector`}>
                <select
                  id={`${id}-sector`}
                  className={projectSelectClass}
                  value={value("client_sector")}
                  onChange={(event) => set("client_sector", event.target.value)}
                >
                  <option value="">Todas</option>
                  {(Object.keys(clientSectorLabel) as ClientSector[]).map(
                    (sector) => (
                      <option key={sector} value={sector}>
                        {clientSectorLabel[sector]}
                      </option>
                    ),
                  )}
                </select>
              </Field>
              <Field label="Contrato de" htmlFor={`${id}-from`}>
                <Input
                  id={`${id}-from`}
                  type="date"
                  value={value("contract_from")}
                  onChange={(event) => set("contract_from", event.target.value)}
                />
              </Field>
              <Field label="Contrato até" htmlFor={`${id}-to`}>
                <Input
                  id={`${id}-to`}
                  type="date"
                  value={value("contract_to")}
                  onChange={(event) => set("contract_to", event.target.value)}
                />
              </Field>
              <Field label="Qtde de itens (mín.)" htmlFor={`${id}-min`}>
                <Input
                  id={`${id}-min`}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="Mín"
                  value={value("assets_min")}
                  onChange={(event) => set("assets_min", event.target.value)}
                />
              </Field>
              <Field label="Qtde de itens (máx.)" htmlFor={`${id}-max`}>
                <Input
                  id={`${id}-max`}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="Máx"
                  value={value("assets_max")}
                  onChange={(event) => set("assets_max", event.target.value)}
                />
              </Field>
            </>
          ) : null}
          {companyField ? (
            <div
              role="group"
              aria-label="Empresa"
              className="grid min-w-0 content-start gap-1"
            >
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Empresa
              </span>
              {companyField}
            </div>
          ) : null}
          <Field label="Tipo de projeto" htmlFor={`${id}-type`}>
            <select
              id={`${id}-type`}
              aria-label="Filtrar por tipo de projeto"
              className={projectSelectClass}
              value={value("project_type")}
              onChange={(event) => set("project_type", event.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(projectTypeLabels).map(([type, label]) => (
                <option key={type} value={type as ProjectType}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {sortField}
          {commercial ? (
            <fieldset className="grid min-w-0 gap-1 sm:col-span-2 lg:col-span-4 xl:col-span-6">
              <legend className="mb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Serviços e conformidade
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {projectServiceOptions.map((service) => {
                  const checked = services.includes(service);
                  return (
                    <label
                      key={service}
                      className={cn(
                        "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold",
                        checked
                          ? "border-primary bg-primary-subtle text-primary"
                          : "border-input text-foreground/80 hover:bg-muted",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-3.5"
                        checked={checked}
                        onChange={() => toggleService(service)}
                      />
                      {service}
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Mostra os projetos com todos os serviços marcados.
              </p>
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

const statusText: Record<ProjectStatus, string> = {
  draft: "Rascunho",
  active: "Ativo",
  paused: "Pausado",
  inactive: "Inativo",
  finished: "Finalizado",
  cancelled: "Cancelado",
  archived: "Arquivado",
};
