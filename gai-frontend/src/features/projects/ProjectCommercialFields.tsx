import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { FormField } from "@/components/base/FormField";
import { MoneyInput } from "@/components/base/MoneyInput";
import { usePermissions } from "@/features/auth/usePermissions";
import { PaymentPlanFields } from "@/features/contracts/PaymentPlanFields";
import {
  clientSectorLabel,
  payerLabel,
  type ClientSector,
  type Payer,
} from "@/features/contracts/contractsApi";
import { SegmentInput } from "@/features/contracts/SegmentInput";
import { financeSettingsApi } from "@/features/finance-settings/financeSettingsApi";
import { formatMoney } from "@/utils/format";
import { projectServiceOptions } from "./projectContractDraft";
import { projectSelectClass } from "./projectFields";

const PlanField = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => <FormField label={label}>{children}</FormField>;

export function ProjectCommercialFields({
  organizationId,
}: {
  /** Só para o administrador da plataforma, que escolhe a organização. */
  organizationId?: number;
} = {}) {
  const { hasPermission } = usePermissions();
  const settings = useQuery({
    queryKey: ["finance-settings"],
    queryFn: financeSettingsApi.overview,
    enabled: hasPermission("finance-settings:read"),
  });
  const origins = settings.data?.current?.values.commercial_origins ?? [];
  const [value, setValue] = useState("");
  const [assets, setAssets] = useState("");
  const [startsOn, setStartsOn] = useState("");
  // Origem "Recorrente" marca o cliente como recorrente; quem digita pode desmarcar.
  const [recurring, setRecurring] = useState(false);
  const perAsset =
    Number(value) > 0 && Number(assets) > 0
      ? formatMoney(Number(value) / Number(assets))
      : null;
  return (
    <div className="grid min-w-0 gap-5">
      <p className="text-sm leading-6 text-muted-foreground">
        Ao salvar, o contrato é criado junto com o projeto. Sem vigência
        informada, o contrato segue as datas previstas do projeto; versões e
        aditivos ficam na aba Contratos.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <FormField label="Data do contrato" optional>
          <input
            type="date"
            className={projectSelectClass}
            name="contract_contracted_on"
          />
        </FormField>
        <FormField label="Valor do contrato (R$)" optional>
          <MoneyInput
            className={projectSelectClass}
            name="contract_original_value"
            onValueChange={setValue}
          />
        </FormField>
        <FormField
          label="Início da vigência"
          optional
          hint="Vazio: segue o início previsto do projeto."
        >
          <input
            type="date"
            className={projectSelectClass}
            name="contract_starts_on"
            onChange={(event) => setStartsOn(event.target.value)}
          />
        </FormField>
        <FormField
          label="Fim da vigência"
          optional
          hint="Vazio: segue o término previsto do projeto."
        >
          <input
            type="date"
            className={projectSelectClass}
            name="contract_ends_on"
            min={startsOn || undefined}
          />
        </FormField>
        <FormField label="Segmento" optional>
          <SegmentInput
            className={projectSelectClass}
            name="contract_segment"
            organizationId={organizationId}
            placeholder="Ex.: Saúde"
          />
        </FormField>
        <FormField label="Natureza do cliente" optional>
          <select
            className={projectSelectClass}
            name="contract_client_sector"
            defaultValue=""
          >
            <option value="">Não informada</option>
            {(Object.keys(clientSectorLabel) as ClientSector[]).map(
              (sector) => (
                <option key={sector} value={sector}>
                  {clientSectorLabel[sector]}
                </option>
              ),
            )}
          </select>
        </FormField>
        {origins.length ? (
          <FormField label="Origem" optional>
            <select
              className={projectSelectClass}
              name="contract_origin_code"
              defaultValue=""
              onChange={(event) => {
                if (event.target.value === "recurring") setRecurring(true);
              }}
            >
              <option value="">Não informada</option>
              {origins.map((origin) => (
                <option key={origin.code} value={origin.code}>
                  {origin.label}
                </option>
              ))}
            </select>
          </FormField>
        ) : null}
        <FormField
          label="Quantidade estimada de itens"
          optional
          hint={perAsset ? `Valor por item: ${perAsset}` : undefined}
        >
          <input
            type="number"
            min="0"
            max="2147483647"
            className={projectSelectClass}
            name="contract_estimated_assets"
            onChange={(event) => setAssets(event.target.value)}
          />
        </FormField>
        <FormField
          label="Número do contrato"
          optional
          hint="Vazio: usa o código do projeto."
        >
          <input
            className={projectSelectClass}
            name="contract_number"
            maxLength={100}
          />
        </FormField>
        {(
          [
            ["contract_expenses_paid_by", "Despesas por conta de"],
            ["contract_tags_paid_by", "Plaquetas por conta de"],
          ] as const
        ).map(([name, label]) => (
          <FormField key={name} label={label} optional>
            <select className={projectSelectClass} name={name} defaultValue="">
              <option value="">Não informado</option>
              {(Object.keys(payerLabel) as Payer[]).map((payer) => (
                <option key={payer} value={payer}>
                  {payerLabel[payer]}
                </option>
              ))}
            </select>
          </FormField>
        ))}
      </div>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-semibold">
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
              checked={recurring}
              onChange={(event) => setRecurring(event.target.checked)}
            />
            Cliente recorrente
          </label>
        </div>
      </fieldset>
      <PaymentPlanFields inputClass={projectSelectClass} Field={PlanField} />
    </div>
  );
}
