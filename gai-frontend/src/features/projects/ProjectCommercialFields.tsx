import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type {
  CommercialErrors,
  CommercialState,
} from "./projectCommercialState";
import { FormField } from "@/components/base/FormField";
import { MoneyInput } from "@/components/base/MoneyInput";
import { usePermissions } from "@/features/auth/usePermissions";
import { PaymentPlanFields } from "@/features/contracts/PaymentPlanFields";
import {
  payerLabel,
  type ClientSector,
  type ContractSnapshot,
  type Payer,
} from "@/features/contracts/contractsApi";
import { SegmentInput } from "@/features/contracts/SegmentInput";
import { financeSettingsApi } from "@/features/finance-settings/financeSettingsApi";
import { formatMoney } from "@/utils/format";
import { projectServiceOptions } from "./projectContractDraft";
import { brazilianStates, projectSelectClass } from "./projectFields";

/**
 * Dados comerciais do cadastro do projeto, na ordem do cadastro do Netlify.
 * Os campos não são controlados: o formulário os lê com FormData ao salvar
 * (ver contractDraftFromForm). Cada parte devolve itens da grade de duas colunas.
 */

type PartProps = {
  initial?: Partial<ContractSnapshot> | null;
  state: CommercialState;
  errors?: CommercialErrors;
  /** Ano, segmento e valor obrigatórios (como no Netlify). */
  required?: boolean;
};

/** Componente estável: criado fora do render para a forma de pagamento não ser remontada. */
const PlanField = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => <FormField label={label}>{children}</FormField>;

const Full = ({ children }: { children: ReactNode }) => (
  <div className="min-w-0 md:col-span-2">{children}</div>
);

/** Ano, Segmento, UF, Tipo e Origem. */
export function CommercialHeadFields({
  initial,
  state,
  errors,
  required,
  organizationId,
  creating,
}: PartProps & { organizationId?: number; creating: boolean }) {
  const { hasPermission } = usePermissions();
  const settings = useQuery({
    queryKey: ["finance-settings"],
    queryFn: financeSettingsApi.overview,
    enabled: hasPermission("finance-settings:read"),
  });
  const origins = settings.data?.current?.values.commercial_origins ?? [];
  const sector = initial?.client_sector ?? (creating ? "private" : "");
  return (
    <>
      <FormField label="Ano" error={errors?.year}>
        <input
          type="number"
          min="2010"
          max="2100"
          step="1"
          className={projectSelectClass}
          name="contract_year"
          placeholder={String(new Date().getFullYear())}
          required={required}
          defaultValue={
            initial?.year ??
            (initial?.contracted_on
              ? Number(initial.contracted_on.slice(0, 4))
              : creating
                ? new Date().getFullYear()
                : "")
          }
        />
      </FormField>
      <FormField label="Segmento" error={errors?.segment}>
        <SegmentInput
          className={projectSelectClass}
          name="contract_segment"
          organizationId={organizationId}
          placeholder="Ex.: Saúde"
          defaultValue={initial?.segment ?? ""}
          required={required}
        />
      </FormField>
      <FormField label="UF" optional>
        <select
          className={projectSelectClass}
          name="contract_state"
          defaultValue={initial?.state ?? ""}
        >
          <option value="">Não informada</option>
          {brazilianStates.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label="Tipo" optional>
        <select
          className={projectSelectClass}
          name="contract_client_sector"
          defaultValue={sector}
        >
          {sector === "" ? <option value="">Não informado</option> : null}
          {(["private", "public"] as ClientSector[]).map((value) => (
            <option key={value} value={value}>
              {value === "private" ? "Privado" : "Público"}
            </option>
          ))}
        </select>
      </FormField>
      {origins.length ? (
        <Full>
          <FormField label="Origem" optional>
            <select
              className={projectSelectClass}
              name="contract_origin_code"
              defaultValue={initial?.commercial_origin_code ?? ""}
              onChange={(event) => {
                if (event.target.value === "recurring")
                  state.setRecurring(true);
              }}
            >
              <option value="">Em branco</option>
              {origins.map((origin) => (
                <option key={origin.code} value={origin.code}>
                  {origin.label}
                </option>
              ))}
            </select>
          </FormField>
        </Full>
      ) : null}
    </>
  );
}

/** "Comissão parceiro": Em branco / Sim / Não. O bloco do parceiro vem logo abaixo. */
export function PartnerCommissionSelect({ state }: PartProps) {
  return (
    <Full>
      <FormField label="Comissão parceiro" optional>
        <select
          className={projectSelectClass}
          name="contract_partner_commission"
          value={state.partner}
          onChange={(event) =>
            state.setPartner(event.target.value as "" | "yes" | "no")
          }
        >
          <option value="">Em branco</option>
          <option value="yes">Sim</option>
          <option value="no">Não</option>
        </select>
      </FormField>
    </Full>
  );
}

/** Local da vistoria, Data do contrato e Valor do contrato. */
export function CommercialContractFields({
  initial,
  state,
  errors,
  required,
  locked,
}: PartProps & {
  /** Contrato já ativo: data e valor originais só mudam por aditivo. */
  locked: boolean;
}) {
  const lockedHint = locked ? "Contrato ativo: altere por aditivo." : undefined;
  return (
    <>
      <Full>
        <FormField label="Local da vistoria" optional>
          <input
            className={projectSelectClass}
            name="contract_survey_location"
            maxLength={120}
            placeholder="Cidade/UF"
            defaultValue={initial?.survey_location ?? ""}
          />
        </FormField>
      </Full>
      <FormField label="Data do contrato" optional hint={lockedHint}>
        <input
          type="date"
          className={projectSelectClass}
          name="contract_contracted_on"
          readOnly={locked}
          defaultValue={initial?.contracted_on ?? ""}
        />
      </FormField>
      <FormField
        label="Valor do contrato (R$)"
        error={errors?.original_value}
        hint={lockedHint}
      >
        <MoneyInput
          className={projectSelectClass}
          name="contract_original_value"
          placeholder="R$ 0,00"
          defaultValue={initial?.original_value ?? ""}
          onValueChange={state.setValue}
          readOnly={locked}
          required={required}
        />
      </FormField>
    </>
  );
}

/** Qtde de itens, Custo por placa, Despesas, Plaqueta, Forma de pagamento e Serviços. */
export function CommercialScopeFields({ initial, state }: PartProps) {
  const perAsset =
    Number(state.value) > 0 && Number(state.assets) > 0
      ? formatMoney(Number(state.value) / Number(state.assets))
      : "";
  const services = new Set(initial?.services ?? []);
  return (
    <>
      <FormField label="Qtde de itens no contrato" optional>
        <input
          type="number"
          min="0"
          max="2147483647"
          className={projectSelectClass}
          name="contract_estimated_assets"
          defaultValue={initial?.estimated_assets ?? ""}
          onChange={(event) => state.setAssets(event.target.value)}
        />
      </FormField>
      <FormField
        label="Custo por placa (R$)"
        hint="Automático: valor do contrato ÷ qtde de itens."
      >
        <input
          className={projectSelectClass}
          value={perAsset}
          placeholder="Calculado automaticamente"
          readOnly
          tabIndex={-1}
        />
      </FormField>
      {(
        [
          [
            "contract_expenses_paid_by",
            "Despesas por conta de",
            "expenses_paid_by",
          ],
          ["contract_tags_paid_by", "Plaqueta por conta de", "tags_paid_by"],
        ] as const
      ).map(([name, label, key]) => (
        <FormField key={name} label={label} optional>
          <select
            className={projectSelectClass}
            name={name}
            defaultValue={initial?.[key] ?? ""}
          >
            <option value="">Não informado</option>
            {(Object.keys(payerLabel) as Payer[]).map((payer) => (
              <option key={payer} value={payer}>
                {payerLabel[payer]}
              </option>
            ))}
          </select>
        </FormField>
      ))}
      <Full>
        <div className="grid gap-5 md:grid-cols-2">
          <PaymentPlanFields
            initial={initial?.payment_plan}
            inputClass={projectSelectClass}
            Field={PlanField}
          />
        </div>
      </Full>
      <Full>
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-[0.71875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Serviços e conformidade
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {projectServiceOptions.map((service) => (
              <label key={service} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="contract_service"
                  value={service}
                  className="size-4"
                  defaultChecked={services.has(service)}
                />
                {service}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="contract_recurring"
                value="true"
                className="size-4"
                checked={state.recurring}
                onChange={(event) => state.setRecurring(event.target.checked)}
              />
              Cliente recorrente
            </label>
          </div>
        </fieldset>
      </Full>
    </>
  );
}

/** Dados do contrato que só o GAI tem: ficam em "Mais detalhes". */
export function CommercialMoreFields({
  initial,
  locked,
  creating,
  errors,
}: {
  initial?: Partial<ContractSnapshot> | null;
  locked: boolean;
  creating: boolean;
  errors?: CommercialErrors;
}) {
  const [startsOn, setStartsOn] = useState(initial?.starts_on ?? "");
  const lockedHint = locked ? "Contrato ativo: altere por aditivo." : undefined;
  return (
    <>
      <FormField
        label="Número do contrato"
        optional
        hint={creating ? "Vazio: usa o código do projeto." : undefined}
      >
        <input
          className={projectSelectClass}
          name="contract_number"
          maxLength={100}
          readOnly={!creating}
          defaultValue={(initial as ContractSnapshot | undefined)?.number ?? ""}
        />
      </FormField>
      <div className="hidden md:block" />
      <FormField
        label="Início da vigência"
        optional
        hint={lockedHint ?? "Vazio: segue o início do inventário."}
      >
        <input
          type="date"
          className={projectSelectClass}
          name="contract_starts_on"
          readOnly={locked}
          defaultValue={initial?.starts_on ?? ""}
          onChange={(event) => setStartsOn(event.target.value)}
        />
      </FormField>
      <FormField
        label="Fim da vigência"
        optional
        hint={lockedHint ?? "Vazio: segue o fim do inventário."}
      >
        <input
          type="date"
          className={projectSelectClass}
          name="contract_ends_on"
          min={startsOn || undefined}
          readOnly={locked}
          defaultValue={initial?.ends_on ?? ""}
        />
      </FormField>
      <FormField
        label="Qtde. meses orçado"
        optional
        error={errors?.budgeted_months}
        hint="Prazo orçado para o projeto, em meses."
      >
        <input
          type="number"
          min="1"
          max="120"
          step="1"
          inputMode="numeric"
          className={projectSelectClass}
          name="contract_budgeted_months"
          defaultValue={initial?.budgeted_months ?? ""}
        />
      </FormField>
    </>
  );
}
