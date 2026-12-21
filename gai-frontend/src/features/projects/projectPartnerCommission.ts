import { usePermissions } from "@/features/auth/usePermissions";

/** Parceiro informado no cadastro: vira uma comissão na aba Comissões. */
export type PartnerCommissionDraft = {
  name: string;
  company: string | null;
  percent: string | null;
};

/** Lê o bloco do parceiro do formulário; nulo quando não foi preenchido. */
export function partnerDraftFromForm(
  form: HTMLFormElement,
): PartnerCommissionDraft | null {
  const values = new FormData(form);
  const text = (key: string) => String(values.get(key) ?? "").trim();
  if (!values.has("partner_name")) return null;
  const percent = text("partner_percent").replace(",", ".");
  return {
    name: text("partner_name"),
    company: text("partner_company") || null,
    percent: percent || null,
  };
}

/** Quem pode registrar comissão a partir do cadastro do projeto. */
export function useCanRegisterCommission() {
  const { hasPermission } = usePermissions();
  return hasPermission("commissions:read") && hasPermission("commissions:edit");
}
