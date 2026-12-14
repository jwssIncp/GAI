import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/http';
import type {
  AnswerPayload,
  ClientEmail,
  MessageChannel,
  TechnicianMessage,
  QuestionLabel,
  QuestionRenameResult,
  CommunicationPreview,
  Preparation,
  PreparationContext,
  PreparationHistory,
  PreparationOverviewPage,
  PreparationOverviewParams,
  PreparationMetadata,
  PreparationTemplate,
  TemplatePayload,
} from './preparationTypes';
const projectPath = (project: number) => `/projects/${project}/preparations`;
const templatePath = (org: number) =>
  `/organizations/${org}/preparation-templates`;
export const preparationKeys = {
  project: (id: number) => ['project-preparation', id] as const,
  openSummary: ['project-preparation-open-summary'] as const,
  /** Lista geral da organização (entrada da aba Kick-off). */
  overview: ['project-preparation-overview'] as const,
  templates: (org?: number) => ['preparation-templates', org] as const,
};
export const preparationApi = {
  overview: (params: PreparationOverviewParams) =>
    api
      .get<PreparationOverviewPage>('/project-preparations', { params })
      .then((r) => r.data),
  context: (id: number) =>
    api
      .get<PreparationContext>(`${projectPath(id)}/context`)
      .then((r) => r.data),
  list: (id: number) =>
    api.get<{ items: Preparation[] }>(projectPath(id)).then((r) => r.data),
  get: (id: number, instance: number) =>
    api.get<Preparation>(`${projectPath(id)}/${instance}`).then((r) => r.data),
  create: (
    id: number,
    payload: PreparationMetadata & {
      template_id: number;
      template_version?: number;
    },
  ) => api.post<Preparation>(projectPath(id), payload).then((r) => r.data),
  update: (
    id: number,
    instance: number,
    payload: PreparationMetadata & { revision: number },
  ) =>
    api
      .patch<Preparation>(`${projectPath(id)}/${instance}`, payload)
      .then((r) => r.data),
  answers: (
    id: number,
    instance: number,
    revision: number,
    answers: AnswerPayload[],
  ) =>
    api
      .patch<Preparation>(`${projectPath(id)}/${instance}/answers`, {
        revision,
        answers,
      })
      .then((r) => r.data),
  transition: (
    id: number,
    instance: number,
    revision: number,
    action: 'approve' | 'reopen' | 'archive',
    /** Obrigatório ao reabrir e ao excluir (arquivar); fica no histórico. */
    reason?: string,
  ) =>
    action === 'archive'
      ? api
          .delete<Preparation>(`${projectPath(id)}/${instance}`, {
            data: { revision, reason },
          })
          .then((r) => r.data)
      : api
          .post<Preparation>(`${projectPath(id)}/${instance}/${action}`, {
            revision,
            ...(reason ? { reason } : {}),
          })
          .then((r) => r.data),
  /** Preenche, sem sobrescrever, as perguntas sem resposta a partir do contrato e das unidades. */
  prefill: (id: number, instance: number, revision: number) =>
    api
      .post<Preparation & { prefilled: number }>(`${projectPath(id)}/${instance}/prefill`, { revision })
      .then((r) => r.data),
  history: (id: number, instance: number, before_id?: number) =>
    api
      .get<PreparationHistory>(`${projectPath(id)}/${instance}/history`, {
        params: { before_id },
      })
      .then((r) => r.data),
  /** Planilha (.xlsx) do kick-off gerada no servidor: só o visível, com observações. */
  exportWorkbook: (id: number, instance: number) =>
    api
      .get<Blob>(`${projectPath(id)}/${instance}/export`, {
        responseType: 'blob',
      })
      .then((r) => r.data),
  /** Kick-offs não concluídos da organização (alerta da sub-aba). */
  openSummary: () =>
    api
      .get<{ open: number }>('/project-preparations/open-summary')
      .then((r) => r.data),
  /** E-mail ao cliente (gerado e, se houver, editado). Fica registrado no histórico. */
  email: (id: number, instance: number) =>
    api
      .get<ClientEmail>(`${projectPath(id)}/${instance}/email`)
      .then((r) => r.data),
  saveEmail: (
    id: number,
    instance: number,
    payload: { email_version: number; source_revision: number; text: string },
  ) =>
    api
      .put<ClientEmail>(`${projectPath(id)}/${instance}/email`, payload)
      .then((r) => r.data),
  restoreEmail: (id: number, instance: number, email_version: number) =>
    api
      .delete<ClientEmail>(`${projectPath(id)}/${instance}/email`, {
        data: { email_version },
      })
      .then((r) => r.data),
  /** Mensagem de WhatsApp (ao técnico ou do grupo), gerada e, se houver, editada. Fica no histórico. */
  message: (id: number, instance: number, channel: MessageChannel) =>
    api
      .get<TechnicianMessage>(`${projectPath(id)}/${instance}/${channel}`)
      .then((r) => r.data),
  saveMessage: (
    id: number,
    instance: number,
    channel: MessageChannel,
    payload: { version: number; source_revision: number; text: string },
  ) =>
    api
      .put<TechnicianMessage>(`${projectPath(id)}/${instance}/${channel}`, payload)
      .then((r) => r.data),
  restoreMessage: (id: number, instance: number, channel: MessageChannel, version: number) =>
    api
      .delete<TechnicianMessage>(`${projectPath(id)}/${instance}/${channel}`, {
        data: { version },
      })
      .then((r) => r.data),
  /** Nome do item no modelo atual (e o texto original), para editar na linha. */
  questionLabel: (id: number, instance: number, questionId: string) =>
    api
      .get<QuestionLabel>(
        `${projectPath(id)}/${instance}/questions/${encodeURIComponent(questionId)}/label`,
      )
      .then((r) => r.data),
  /** Publica nova versão do modelo com o novo nome; kick-offs em andamento recebem o texto. */
  renameQuestion: (
    id: number,
    instance: number,
    questionId: string,
    payload: { template_version: number; label: string },
  ) =>
    api
      .put<QuestionRenameResult>(
        `${projectPath(id)}/${instance}/questions/${encodeURIComponent(questionId)}/label`,
        payload,
      )
      .then((r) => r.data),
  communication: (
    id: number,
    instance: number,
    channel: 'email' | 'guidance',
  ) =>
    api
      .get<CommunicationPreview>(
        `${projectPath(id)}/${instance}/communication`,
        { params: { channel } },
      )
      .then((r) => r.data),
  templates: (org: number) =>
    api
      .get<{ items: PreparationTemplate[] }>(templatePath(org))
      .then((r) => r.data),
  template: (org: number, id: number) =>
    api
      .get<PreparationTemplate>(`${templatePath(org)}/${id}`)
      .then((r) => r.data),
  version: (org: number, id: number, version: number) =>
    api
      .get<{
        name: string;
        version: number;
        questions: TemplatePayload['questions'];
      }>(`${templatePath(org)}/${id}/versions/${version}`)
      .then((r) => r.data),
  createTemplate: (org: number, payload: TemplatePayload) =>
    api
      .post<PreparationTemplate>(templatePath(org), payload)
      .then((r) => r.data),
  updateTemplate: (
    org: number,
    id: number,
    payload: Omit<TemplatePayload, 'kind'> & { expected_version: number },
  ) =>
    api
      .patch<PreparationTemplate>(`${templatePath(org)}/${id}`, payload)
      .then((r) => r.data),
  cloneTemplate: (org: number, id: number) =>
    api
      .post<PreparationTemplate>(`${templatePath(org)}/${id}/clone`)
      .then((r) => r.data),
  archiveTemplate: (org: number, id: number, revision: number) =>
    api
      .delete<PreparationTemplate>(`${templatePath(org)}/${id}`, {
        data: { revision },
      })
      .then((r) => r.data),
};
export function usePreparationContext(projectId: number) {
  return useQuery({
    queryKey: [...preparationKeys.project(projectId), 'context'],
    queryFn: () => preparationApi.context(projectId),
    retry: false,
    enabled: Number.isSafeInteger(projectId) && projectId > 0,
  });
}
export function usePreparations(projectId: number) {
  return useQuery({
    queryKey: [...preparationKeys.project(projectId), 'list'],
    queryFn: () => preparationApi.list(projectId),
    retry: false,
    enabled: Number.isSafeInteger(projectId) && projectId > 0,
  });
}
export function usePreparation(projectId: number, id?: number) {
  return useQuery({
    queryKey: [...preparationKeys.project(projectId), 'detail', id],
    queryFn: () => preparationApi.get(projectId, id!),
    retry: false,
    enabled: Boolean(id),
  });
}
export function usePreparationTemplates(org?: number) {
  return useQuery({
    queryKey: preparationKeys.templates(org),
    queryFn: () => preparationApi.templates(org!),
    retry: false,
    enabled: Boolean(org),
  });
}
/** Alerta ⚠ da sub-aba Kick-off: quantidade de kick-offs não concluídos. */
/** Lista geral de kick-offs da organização, com busca, situação e paginação. */
export function usePreparationOverview(params: PreparationOverviewParams) {
  return useQuery({
    queryKey: [...preparationKeys.overview, params],
    queryFn: () => preparationApi.overview(params),
    placeholderData: (previous) => previous,
  });
}
export function useOpenKickoffs(enabled: boolean) {
  return useQuery({
    queryKey: preparationKeys.openSummary,
    queryFn: preparationApi.openSummary,
    retry: false,
    enabled,
    staleTime: 60_000,
  });
}
export function usePreparationMutation<T, TResult>(
  projectId: number,
  operation: (input: T) => Promise<TResult>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: operation,
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: preparationKeys.project(projectId),
      });
      await client.invalidateQueries({ queryKey: preparationKeys.openSummary });
      await client.invalidateQueries({ queryKey: preparationKeys.overview });
    },
  });
}
