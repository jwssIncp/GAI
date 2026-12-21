import { useState } from "react";
import type { ContractSnapshot } from "@/features/contracts/contractsApi";

export type CommercialErrors = Partial<
  Record<"year" | "segment" | "original_value" | "budgeted_months", string>
>;

/** Estado compartilhado entre as partes (custo por placa, recorrente, parceiro). */
export function useCommercialState(initial?: Partial<ContractSnapshot> | null) {
  const [value, setValue] = useState(initial?.original_value ?? "");
  const [assets, setAssets] = useState(
    initial?.estimated_assets == null ? "" : String(initial.estimated_assets),
  );
  // Origem "Recorrente" marca o cliente como recorrente; quem digita pode desmarcar.
  const [recurring, setRecurring] = useState(Boolean(initial?.recurring));
  const [partner, setPartner] = useState<"" | "yes" | "no">(
    initial?.partner_commission ?? "",
  );
  return {
    value,
    setValue,
    assets,
    setAssets,
    recurring,
    setRecurring,
    partner,
    setPartner,
  };
}
export type CommercialState = ReturnType<typeof useCommercialState>;
