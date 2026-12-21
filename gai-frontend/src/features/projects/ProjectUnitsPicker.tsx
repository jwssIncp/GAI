import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { companyUnitsApi } from "@/api/endpoints";
import { normalizePage } from "@/api/pagination";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/usePermissions";
import type { CompanyUnit } from "@/types/api";
import {
  newAddressRow,
  useCanAssignUnits,
  type AddressRow,
} from "./projectAddresses";
import { projectSelectClass } from "./projectFields";

const PAGE_SIZE = 100;

/**
 * "Endereços" do cadastro, como no Netlify, mas ligados ao cadastro da empresa:
 * cada linha é uma unidade da empresa contratante com a quantidade de itens dela.
 * Unidade nova é cadastrada na empresa ("Cadastrar unidade na empresa").
 */
export function ProjectUnitsPicker({
  companyId,
  value,
  onChange,
  savedIds,
}: {
  companyId?: number;
  value: AddressRow[];
  onChange: (rows: AddressRow[]) => void;
  /** Unidades já vinculadas (edição): removê-las exige permissão própria. */
  savedIds?: ReadonlySet<number>;
}) {
  const { hasPermission } = usePermissions();
  const canAssign = useCanAssignUnits();
  const canRemoveSaved = hasPermission("project-units:remove");
  const [open, setOpen] = useState(value.length > 0);
  const units = useQuery({
    queryKey: ["company-units", "project-registration", companyId],
    queryFn: () =>
      companyUnitsApi.list(companyId!, {
        page: 1,
        page_size: PAGE_SIZE,
        status: "active",
      }),
    enabled: canAssign && Boolean(companyId),
  });
  if (!canAssign && !value.length) return null;
  const options = units.data
    ? normalizePage<CompanyUnit>(units.data).items
    : [];
  const chosen = new Set(value.map((row) => row.company_unit_id));
  const total = value.reduce(
    (sum, row) => sum + (Number(row.estimated_assets) || 0),
    0,
  );
  const filled = value.filter((row) => row.company_unit_id).length;
  const update = (key: string, patch: Partial<AddressRow>) =>
    onChange(
      value.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  const summary = filled
    ? `${filled} ${filled === 1 ? "unidade" : "unidades"}${total ? ` · ${total.toLocaleString("pt-BR")} itens` : ""}`
    : "";
  return (
    <div className="grid gap-3 border-t border-border/60 pt-4 md:col-span-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[0.71875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          Endereços
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-expanded={open}
          onClick={() => {
            if (!open && !value.length && canAssign)
              onChange([newAddressRow()]);
            setOpen((current) => !current);
          }}
        >
          {open ? "Ocultar endereços" : "Adicionar endereços"}
        </Button>
        {summary ? (
          <span className="text-xs text-muted-foreground">{summary}</span>
        ) : null}
      </div>
      {open ? (
        <div className="grid gap-2">
          {!companyId ? (
            <p className="text-sm text-muted-foreground">
              Escolha a empresa contratante para listar as unidades.
            </p>
          ) : null}
          {companyId && units.isSuccess && !options.length && !value.length ? (
            <p className="text-sm text-muted-foreground">
              A empresa ainda não tem unidade ativa cadastrada.
            </p>
          ) : null}
          {value.map((row, index) => {
            const saved = savedIds?.has(Number(row.company_unit_id)) ?? false;
            const known = options.some(
              (unit) => String(unit.id) === row.company_unit_id,
            );
            return (
              <div
                key={row.key}
                className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
              >
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Unidade {index + 1}
                  <select
                    className={projectSelectClass}
                    value={row.company_unit_id}
                    disabled={!canAssign || saved}
                    onChange={(event) =>
                      update(row.key, { company_unit_id: event.target.value })
                    }
                  >
                    <option value="">Selecione a unidade</option>
                    {row.company_unit_id && !known ? (
                      <option value={row.company_unit_id}>
                        {row.label ?? `Unidade ${row.company_unit_id}`}
                      </option>
                    ) : null}
                    {options
                      .filter(
                        (unit) =>
                          String(unit.id) === row.company_unit_id ||
                          !chosen.has(String(unit.id)),
                      )
                      .map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unitLabel(unit)}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Qtde de itens
                  <input
                    type="number"
                    min="0"
                    max="2147483647"
                    className={projectSelectClass}
                    value={row.estimated_assets}
                    disabled={!canAssign}
                    onChange={(event) =>
                      update(row.key, { estimated_assets: event.target.value })
                    }
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remover unidade ${index + 1}`}
                  disabled={saved ? !canRemoveSaved : !canAssign}
                  onClick={() =>
                    onChange(value.filter((item) => item.key !== row.key))
                  }
                >
                  <Trash2 size={15} aria-hidden="true" />
                </Button>
              </div>
            );
          })}
          {canAssign && companyId ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onChange([...value, newAddressRow()])}
              >
                <Plus size={14} aria-hidden="true" /> Nova unidade
              </Button>
              {hasPermission("company-units:create") ? (
                <a
                  href={`/app/companies/${companyId}`}
                  target="_blank"
                  // Com opener a nova aba herda a sessão; é uma tela do próprio GAI.
                  rel="opener"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                >
                  Cadastrar unidade na empresa
                  <ExternalLink size={12} aria-hidden />
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              ) : null}
              <button
                type="button"
                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                onClick={() => void units.refetch()}
              >
                Atualizar lista de unidades
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function unitLabel(unit: CompanyUnit) {
  return unit.code ? `${unit.name} (${unit.code})` : unit.name;
}
