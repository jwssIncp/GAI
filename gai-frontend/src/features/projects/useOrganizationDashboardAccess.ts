import { useAuth } from "@/features/auth/AuthContext";
import { usePermissions } from "@/features/auth/usePermissions";

/**
 * Visão gerencial (dashboard da organização e indicadores comerciais) só existe para o
 * administrador da organização; os demais perfis veem os KPIs de contagem da lista.
 */
export function useOrganizationDashboardAccess() {
  const { user } = useAuth();
  const { hasPermission } = usePermissions();
  const overview = Boolean(
    user?.role_assignments.some((r) => r.role_key === "ORG_ADMIN") &&
    !user.role_assignments.some((r) => r.role_key === "PLATFORM_ADMIN"),
  );
  return {
    overview,
    commercial: overview && hasPermission("commercial-indicators:read"),
  };
}
