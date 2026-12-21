import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FormField } from "@/components/base/FormField";
import { useCanRegisterCommission } from "./projectPartnerCommission";
import { commissionsApi, pctBr } from "@/features/commissions/commissionsApi";
import { projectSelectClass } from "./projectFields";

/**
 * Bloco "Nome do parceiro / Empresa do parceiro / % Comissão", aberto quando
 * "Comissão parceiro" é Sim. Ao salvar, a comissão vai para a aba Comissões.
 * Se o projeto já tem comissão registrada, mostra a(s) existente(s) em vez de
 * oferecer outra, para não duplicar.
 */
export function ProjectPartnerCommissionFields({
  projectId,
  error,
}: {
  projectId?: number;
  error?: string;
}) {
  const allowed = useCanRegisterCommission();
  const existing = useQuery({
    queryKey: ["commissions", { project_id: projectId }],
    queryFn: () => commissionsApi.list({ project_id: projectId }),
    enabled: allowed && Boolean(projectId),
  });
  const partners = useQuery({
    queryKey: ["commission-partners"],
    queryFn: commissionsApi.partners,
    enabled: allowed,
  });
  if (!allowed) return null;
  if (projectId && existing.isLoading)
    return (
      <p className="text-sm text-muted-foreground md:col-span-2">
        Carregando comissões do projeto…
      </p>
    );
  const rows = existing.data?.items ?? [];
  if (rows.length)
    return (
      <div className="grid gap-1 rounded-xl border border-border/60 p-4 text-sm md:col-span-2">
        {rows.map((row) => (
          <p key={row.id}>
            <span className="font-semibold">{row.partner_name}</span>
            {row.percent ? ` · ${pctBr(row.percent)}` : null}
          </p>
        ))}
        <Link
          className="w-fit font-semibold text-primary underline"
          to={`/app/finance/commissions?project_id=${projectId}`}
        >
          Abrir em Comissões
        </Link>
      </div>
    );
  return (
    <div className="grid gap-3 rounded-xl border border-border/60 p-4 md:col-span-2">
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Nome do parceiro" error={error}>
          <input
            className={projectSelectClass}
            name="partner_name"
            list="project-partner-options"
            maxLength={150}
            placeholder="Nome"
            required
          />
        </FormField>
        <FormField label="Empresa do parceiro" optional>
          <input
            className={projectSelectClass}
            name="partner_company"
            maxLength={150}
            placeholder="Empresa"
          />
        </FormField>
        <FormField label="% Comissão" optional>
          <input
            className={projectSelectClass}
            name="partner_percent"
            inputMode="decimal"
            placeholder="0,00"
            pattern="\d{1,3}([.,]\d{1,2})?"
          />
        </FormField>
      </div>
      <datalist id="project-partner-options">
        {(partners.data ?? []).map((partner) => (
          <option key={partner.id} value={partner.name}>
            {partner.company ?? undefined}
          </option>
        ))}
      </datalist>
      <p className="text-xs text-muted-foreground">
        Ao salvar, a comissão é enviada para a aba Comissões.
      </p>
    </div>
  );
}
