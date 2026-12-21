import { useMutation, useQueryClient } from "@tanstack/react-query";
import { projectsApi } from "@/api/endpoints";
import { useToast } from "@/components/ui/toast-context";
import { usePermissions } from "@/features/auth/usePermissions";
import { commissionsApi } from "@/features/commissions/commissionsApi";
import type { Contract } from "@/features/contracts/contractsApi";
import type {
  CreateProjectRequest,
  Project,
  UpdateProjectRequest,
} from "@/types/api";
import type { ProjectFormSubmission } from "./ProjectForm";
import type { PartnerCommissionDraft } from "./projectPartnerCommission";
import {
  projectKeys,
  useCreateProject,
  useCreateProjectWithContract,
} from "./projectQueries";

/**
 * Registra a comissão do parceiro informada no cadastro. Usa o parceiro já
 * cadastrado com o mesmo nome; sem ele, cadastra (exige permissão própria).
 */
async function registerPartnerCommission(
  projectId: number,
  draft: PartnerCommissionDraft,
  contractValue: string | null,
  canCreatePartner: boolean,
) {
  const key = (value: string | null | undefined) =>
    (value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const partners = await commissionsApi.partners();
  const sameName = partners.filter((p) => key(p.name) === key(draft.name));
  const partner =
    sameName.find((p) => key(p.company) === key(draft.company)) ?? sameName[0];
  let partnerId = partner?.id;
  if (!partnerId) {
    if (!canCreatePartner)
      throw new Error(
        `O parceiro "${draft.name}" não está cadastrado e você não tem permissão para cadastrá-lo.`,
      );
    partnerId = (
      await commissionsApi.createPartner({
        name: draft.name,
        company: draft.company,
      })
    ).id;
  }
  await commissionsApi.create({
    project_id: projectId,
    partner_id: partnerId,
    ...(contractValue ? { contract_value: contractValue } : {}),
    ...(draft.percent ? { percent: draft.percent } : {}),
  });
}

/** Comissão depois do projeto salvo: se falhar, o projeto continua salvo e o aviso diz o que fazer. */
function useCommissionStep() {
  const { hasPermission } = usePermissions();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return async (
    projectId: number,
    submission: ProjectFormSubmission,
    contractValue: string | null,
  ) => {
    if (!submission.commission) return;
    try {
      await registerPartnerCommission(
        projectId,
        submission.commission,
        contractValue,
        hasPermission("commission-partners:edit"),
      );
      await queryClient.invalidateQueries({ queryKey: ["commissions"] });
      await queryClient.invalidateQueries({
        queryKey: ["commission-partners"],
      });
    } catch (error) {
      toast({
        title: "Comissão não registrada",
        description: `O projeto foi salvo, mas a comissão do parceiro não: ${
          error instanceof Error ? error.message : "tente pela aba Comissões."
        }`,
        tone: "error",
      });
    }
  };
}

/** Criação do projeto, com o contrato junto quando há dados comerciais. */
export function useProjectCreation() {
  const create = useCreateProject();
  const createWithContract = useCreateProjectWithContract();
  const commissionStep = useCommissionStep();
  const { toast } = useToast();
  async function submit(submission: ProjectFormSubmission): Promise<Project> {
    const { contract } = submission;
    const payload: CreateProjectRequest = {
      ...(submission.project as CreateProjectRequest),
      ...(submission.units?.length ? { units: submission.units } : {}),
    };
    const project = contract
      ? (
          await createWithContract.mutateAsync({
            project: payload,
            contract,
          })
        ).project
      : await create.mutateAsync(payload);
    toast({
      title: "Projeto criado",
      description: contract
        ? `${project.name} foi criado como rascunho, com o contrato.`
        : `${project.name} foi criado como rascunho.`,
      tone: "success",
    });
    await commissionStep(
      project.id,
      submission,
      contract?.original_value ?? null,
    );
    return project;
  }
  return { submit, busy: create.isPending || createWithContract.isPending };
}

/** Edição do cadastro: projeto, contrato, aditivo e unidades numa só gravação. */
export function useProjectEditing(project: Project, contract: Contract | null) {
  const queryClient = useQueryClient();
  const commissionStep = useCommissionStep();
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: (submission: ProjectFormSubmission) =>
      projectsApi.updateRegistration(project.id, {
        project: submission.project as UpdateProjectRequest,
        ...(submission.contract
          ? {
              contract: {
                ...(contract
                  ? { id: contract.id, revision: contract.revision }
                  : {}),
                data: submission.contract,
              },
            }
          : {}),
        ...(submission.reason ? { reason: submission.reason } : {}),
        ...(submission.amendment ? { amendment: submission.amendment } : {}),
        ...(submission.units ? { units: submission.units } : {}),
      }),
    onSuccess: async (result) => {
      queryClient.setQueryData(projectKeys.detail(project.id), result.project);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      await queryClient.invalidateQueries({ queryKey: ["contracts"] });
      await queryClient.invalidateQueries({ queryKey: ["project-units"] });
      await queryClient.invalidateQueries({ queryKey: ["company-units"] });
    },
  });
  async function submit(submission: ProjectFormSubmission) {
    await mutation.mutateAsync(submission);
    toast({
      title: "Projeto atualizado",
      description: "As alterações do cadastro foram salvas.",
      tone: "success",
    });
    await commissionStep(
      project.id,
      submission,
      submission.contract?.original_value ??
        contract?.data.current_value ??
        null,
    );
  }
  return { submit, busy: mutation.isPending };
}
