import { usePermissions } from "@/features/auth/usePermissions";
import type { ProjectUnitInput } from "@/types/api";

/** Linha de "Endereços": unidade da empresa e a quantidade de itens nela. */
export type AddressRow = {
  /** Chave estável da linha na tela. */
  key: string;
  company_unit_id: string;
  estimated_assets: string;
  /** Nome da unidade quando ela não está na lista de ativas (ex.: já inativada). */
  label?: string;
};

let sequence = 0;
export const newAddressRow = (row: Partial<AddressRow> = {}): AddressRow => ({
  key: `address-${++sequence}`,
  company_unit_id: "",
  estimated_assets: "",
  ...row,
});

/** Linhas preenchidas, no formato da API. */
export function addressesToUnits(rows: AddressRow[]): ProjectUnitInput[] {
  return rows
    .filter((row) => Number(row.company_unit_id) > 0)
    .map((row) => ({
      company_unit_id: Number(row.company_unit_id),
      estimated_assets:
        row.estimated_assets === "" ? null : Number(row.estimated_assets),
    }));
}

/** Quem pode vincular unidades ao projeto no cadastro. */
export function useCanAssignUnits() {
  const { hasPermission } = usePermissions();
  return (
    hasPermission("project-units:assign") && hasPermission("company-units:read")
  );
}
