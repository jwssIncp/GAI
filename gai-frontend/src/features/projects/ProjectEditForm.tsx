import { useQuery } from "@tanstack/react-query";
import { projectUnitsApi } from "@/api/endpoints";
import { ErrorState, LoadingState } from "@/components/base/States";
import { usePermissions } from "@/features/auth/usePermissions";
import { contractsApi } from "@/features/contracts/contractsApi";
import { mainContract } from "./projectContractDraft";
import type { Project } from "@/types/api";
import { ProjectForm } from "./ProjectForm";
import { useProjectEditing } from "./useProjectCreation";

/**
 * Edição do cadastro do projeto com os mesmos campos da criação. Carrega o
 * contrato e as unidades antes de abrir, porque os campos partem desses valores.
 */
export function ProjectEditForm({
  project,
  onDone,
}: {
  project: Project;
  onDone: () => void;
}) {
  const { hasPermission } = usePermissions();
  const contracts = useQuery({
    queryKey: ["contracts", project.id],
    queryFn: () => contractsApi.list(project.id),
    enabled: hasPermission("contracts:read"),
  });
  const units = useQuery({
    queryKey: ["project-units", project.id, "registration"],
    queryFn: () => projectUnitsApi.list(project.id),
    enabled: hasPermission("project-units:read"),
  });
  const contract = mainContract(contracts.data ?? []);
  const { submit, busy } = useProjectEditing(project, contract);
  if (contracts.isLoading || units.isLoading)
    return <LoadingState label="Carregando cadastro do projeto" />;
  const failed = contracts.isError ? contracts : units.isError ? units : null;
  if (failed)
    return (
      <ErrorState
        message={
          failed.error instanceof Error ? failed.error.message : undefined
        }
        onRetry={() => void failed.refetch()}
      />
    );
  return (
    <ProjectForm
      mode="edit"
      initial={project}
      contract={contract}
      units={units.data?.items ?? []}
      busy={busy}
      onSubmit={submit}
      onCancel={onDone}
      onComplete={onDone}
    />
  );
}
