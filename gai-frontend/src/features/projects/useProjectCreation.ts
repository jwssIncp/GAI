import { useToast } from "@/components/ui/toast-context";
import type {
  CreateProjectRequest,
  Project,
  UpdateProjectRequest,
} from "@/types/api";
import type { ProjectContractDraft } from "./projectContractDraft";
import {
  useCreateProject,
  useCreateProjectWithContract,
} from "./projectQueries";

/** Criação do projeto, com o contrato junto quando os dados comerciais foram informados. */
export function useProjectCreation() {
  const create = useCreateProject();
  const createWithContract = useCreateProjectWithContract();
  const { toast } = useToast();
  async function submit(
    payload: CreateProjectRequest | UpdateProjectRequest,
    contract: ProjectContractDraft | null,
  ): Promise<Project> {
    const project = contract
      ? (
          await createWithContract.mutateAsync({
            project: payload as CreateProjectRequest,
            contract,
          })
        ).project
      : await create.mutateAsync(payload as CreateProjectRequest);
    toast({
      title: "Projeto criado",
      description: contract
        ? `${project.name} foi criado como rascunho, com o contrato.`
        : `${project.name} foi criado como rascunho.`,
      tone: "success",
    });
    return project;
  }
  return { submit, busy: create.isPending || createWithContract.isPending };
}
