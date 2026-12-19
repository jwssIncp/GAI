import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { companyUnitsApi } from "@/api/endpoints";
import { normalizePage } from "@/api/pagination";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/features/auth/usePermissions";
import type { CompanyUnit } from "@/types/api";

/** Quantas unidades aparecem de uma vez; acima disso, a busca filtra. */
const PAGE_SIZE = 100;

/**
 * Unidades da empresa atendidas pelo projeto, escolhidas já na criação.
 * Só aparece para quem pode vincular unidades e quando a empresa tem unidade ativa;
 * as demais continuam sendo vinculadas no Resumo do projeto.
 */
export function ProjectUnitsPicker({
  companyId,
  value,
  onChange,
  disabled,
}: {
  companyId?: number;
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
}) {
  const { hasPermission } = usePermissions();
  const allowed =
    hasPermission("project-units:assign") &&
    hasPermission("company-units:read");
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim());
  const query = useQuery({
    queryKey: ["company-units", "project-creation", companyId, term],
    queryFn: () =>
      companyUnitsApi.list(companyId!, {
        page: 1,
        page_size: PAGE_SIZE,
        status: "active",
        search: term || undefined,
      }),
    enabled: allowed && Boolean(companyId),
  });
  if (!allowed || !companyId || !query.data) return null;
  const page = normalizePage<CompanyUnit>(query.data);
  // Sem unidade ativa na empresa (e sem busca em andamento), não há o que escolher.
  if (!term && page.totalItems === 0) return null;
  const chosen = new Set(value);
  const toggle = (id: number) =>
    onChange(
      chosen.has(id) ? value.filter((item) => item !== id) : [...value, id],
    );
  return (
    <fieldset className="grid gap-1.5 text-sm" disabled={disabled}>
      {/* Mesmo visual do rótulo do FormField, com a contagem no lugar de "Opcional". */}
      <legend className="mb-1.5 flex w-full items-center justify-between gap-3">
        <span className="text-[0.71875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          Unidades atendidas
        </span>
        <span className="text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground">
          {value.length
            ? `${value.length} escolhida${value.length > 1 ? "s" : ""}`
            : "Opcional"}
        </span>
      </legend>
      {term || page.totalItems > 10 ? (
        <Input
          aria-label="Buscar unidade"
          placeholder="Buscar unidade"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      ) : null}
      <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
        {page.items.length ? (
          page.items.map((unit) => (
            <label key={unit.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={chosen.has(unit.id)}
                onChange={() => toggle(unit.id)}
              />
              {unit.code ? `${unit.name} (${unit.code})` : unit.name}
            </label>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhuma unidade ativa encontrada.
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {page.totalItems > page.items.length
          ? `Mostrando ${page.items.length} de ${page.totalItems}; use a busca para achar as demais. `
          : ""}
        Também é possível vincular unidades depois, no Resumo do projeto.
      </p>
    </fieldset>
  );
}
