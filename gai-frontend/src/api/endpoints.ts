import { api, ApiError } from './http';
import type {
  AccountingImportBatch,
  AccountingImportError,
  Company,
  CompanyUnit,
  CreateCompanyRequest,
  UpdateCompanyRequest,
  CreateFieldAgentRequest,
  CreateExpenseAttachmentUploadRequest,
  CreateInventoryItemImageUploadRequest,
  CreateOrganizationRequest,
  OrganizationListParams,
  UpdateOrganizationRequest,
  CreateProjectRequest,
  CreateUserRequest,
  CurrentUser,
  ConfirmExpenseAttachmentUploadRequest,
  ConfirmImportFileUploadRequest,
  FieldAgent,
  FieldAgentListParams,
  ConfirmInventoryItemImageUploadRequest,
  InventoryItem,
  InventoryItemImage,
  InventoryItemImageDownloadUrlResponse,
  InventoryItemImageUploadUrlResponse,
  InventoryAccountingItem,
  InventoryAccountingItemInput,
  InventoryAccountingItemStatus,
  CreateInventoryPendingIssueRequest,
  GenerateInventoryPendingIssuesResponse,
  FieldAgentPayment,
  PaymentInput,
  PaymentStatus,
  PaymentSummary,
  MarkAsPaidRequest,
  Expense,
  ExpenseInput,
  ExpenseStatus,
  ExpenseAttachment,
  ExpenseAttachmentDownloadUrlResponse,
  ExpenseAttachmentUploadUrlResponse,
  ExportJob,
  ExportJobDownloadUrlResponse,
  ExportJobStatus,
  ExportJobType,
  CreateImportFileUploadRequest,
  ImportFile,
  ImportFileDownloadUrlResponse,
  ImportFileUploadUrlResponse,
  ImportPayload,
  ImportPayloadError,
  ImportPayloadInput,
  ImportSession,
  ImportSessionInput,
  ImportSessionStatus,
  RejectExpenseRequest,
  InventoryPendingIssue,
  InventoryPendingIssueInput,
  InventoryPendingIssueSeverity,
  InventoryPendingIssueStatus,
  InventoryPendingIssueType,
  ResolveInventoryPendingIssueRequest,
  InventoryItemInput,
  AssignProjectFieldAgentRequest,
  LoginRequest,
  LoginResponse,
  OrgRole,
  Organization,
  PageParams,
  PaginatedItems,
  Permission,
  Project,
  ProjectUnit,
  ProjectUnitListResponse,
  ProjectFieldAgent,
  ProjectSummary,
  ProjectDashboardAnalytics,
  ProjectDashboardParams,
  UpdateFieldAgentRequest,
  UpdateProjectRequest,
  UpdateProjectFieldAgentRequest,
  User,
  MetaPaginated,
  AssetValuation,
  ConsolidationDecision,
  ConfirmInventoryEvidenceUploadRequest,
  CreateInventoryEvidenceUploadRequest,
  CreateInventoryObservationRequest,
  ExpenseAccountability,
  ExpenseAccountabilityStatus,
  ExpenseInstallment,
  InventoryEvidence,
  InventoryEvidenceDownloadUrlResponse,
  InventoryEvidenceUploadUrlResponse,
  InventoryObservation,
  InventoryReconciliation,
  InventoryReconciliationRun,
  InventoryRound,
  InventoryRoundKind,
  InventoryRoundStatus,
  InventorySession,
  InventorySessionDetail,
  InventorySessionStartResponse,
  InventorySessionStatus,
  PlateHistoryEntry,
  ReconciliationStatus,
  PlateReport,
  BulkUpdateRequest,
  CatalogAsset,
  InventoryItemHistoryEntry,
} from '@/types/api';

export const authApi = {
  activate: (token: string, new_password: string) => api.post<{ message: string }>('/auth/activation/confirm', { token, new_password }).then(r => r.data),
  changePassword: (current_password: string, new_password: string) => api.post<{ message: string }>('/auth/password/change', { current_password, new_password }).then(r => r.data),
  login: (payload: LoginRequest) => api.post<LoginResponse>('/auth/login', payload).then((r) => r.data),
  logout: () => api.post<void>('/auth/logout').then((r) => r.data),
  me: () => api.get<CurrentUser>('/auth/me').then((r) => r.data),
  requestPasswordReset: (email: string) => api.post<{ message: string }>('/auth/password-reset/request', { email }).then((r) => r.data),
  confirmPasswordReset: (token: string, new_password: string) =>
    api.post<{ message: string }>('/auth/password-reset/confirm', { token, new_password }).then((r) => r.data),
};

export const organizationsApi = {
  list: (params: OrganizationListParams) => api.get<PaginatedItems<Organization>>('/organizations', { params }).then((r) => r.data),
  create: (payload: CreateOrganizationRequest) => api.post<Organization>('/organizations', payload).then((r) => r.data),
  get: (id: number) => api.get<Organization>(`/organizations/${id}`).then((r) => r.data),
  update: (id: number, payload: UpdateOrganizationRequest) => api.patch<Organization>(`/organizations/${id}`, payload).then((r) => r.data),
  deactivate: (id: number) => api.post<Organization>(`/organizations/${id}/deactivate`).then((r) => r.data),
  activate: (id: number) => api.post<Organization>(`/organizations/${id}/activate`).then((r) => r.data),
};

export const usersApi = {
  options: () => api.get<{ invitation_available: boolean; password_min_length: number; password_max_length: number; temporary_password_ttl_hours?: number }>('/users/form-options').then(r => r.data),
  resetPassword: (id: number, password: string) => api.post<{ message: string }>(`/users/${id}/password-reset`, { password }).then(r => r.data),
  resendInvitation: (id: number) => api.post<{ invitation_delivery: string }>(`/users/${id}/invitation/resend`).then(r => r.data),
  block: (id: number) => api.post<User>(`/users/${id}/block`).then(r => r.data),
  unblock: (id: number) => api.post<User>(`/users/${id}/unblock`).then(r => r.data),
  list: (params: PageParams & { role?: string; role_id?: number; scope?: 'PLATFORM' | 'ORGANIZATION'; sort_by?: string; sort_order?: string }) => api.get<MetaPaginated<User>>('/users', { params }).then((r) => r.data),
  create: (payload: CreateUserRequest) => api.post<User>('/users', payload).then((r) => r.data),
  get: (id: number) => api.get<User>(`/users/${id}`).then((r) => r.data),
  update: (id: number, payload: import('@/types/api').UpdateUserRequest) => api.patch<User>(`/users/${id}`, payload).then((r) => r.data),
  deactivate: (id: number) => api.post<User>(`/users/${id}/deactivate`).then((r) => r.data),
  activate: (id: number) => api.post<User>(`/users/${id}/activate`).then((r) => r.data),
  assignments: (userId: number) => api.get<import('@/types/api').RoleAssignment[]>(`/users/${userId}/role-assignments`).then((r) => r.data),
  assignRole: (userId: number, role_id: number) => api.post(`/users/${userId}/role-assignments`, { role_id }).then((r) => r.data),
  revokeRole: (userId: number, assignmentId: number) => api.delete(`/users/${userId}/role-assignments/${assignmentId}`),
  replaceRoles: (userId: number, role_ids: number[]) => api.put(`/users/${userId}/role-assignments`, { role_ids }).then((r) => r.data),
};

export const rbacApi = {
  profiles: (organizationId?: number) => api.get<import('@/types/api').AccessProfile[]>('/access-profiles', { params: { organization_id: organizationId } }).then((r) => r.data),
  permissions: () => api.get<Permission[]>('/permissions', { params: { scope: 'ORGANIZATION' } }).then((r) => r.data),
  roles: (organizationId: number) => api.get<OrgRole[]>(`/organizations/${organizationId}/roles`).then((r) => r.data),
  createRole: (organizationId: number, payload: { name: string; description?: string; permission_ids: number[] }) =>
    api.post<OrgRole>(`/organizations/${organizationId}/roles`, payload).then((r) => r.data),
  updateRole: (organizationId: number, roleId: number, payload: { name?: string; description?: string; permission_ids?: number[]; is_active?: boolean }) =>
    api.patch<OrgRole>(`/organizations/${organizationId}/roles/${roleId}`, payload).then((r) => r.data),
  deleteRole: (organizationId: number, roleId: number) => api.delete(`/organizations/${organizationId}/roles/${roleId}`),
  getRole: (organizationId: number, roleId: number) => api.get<OrgRole>(`/organizations/${organizationId}/roles/${roleId}`).then((r) => r.data),
};

export const companiesApi = {
  list: (params: PageParams & { document?: string; city?: string; state?: string }) => api.get<PaginatedItems<Company>>('/companies', { params }).then((r) => r.data),
  create: (payload: CreateCompanyRequest) => api.post<Company>('/companies', payload).then((r) => r.data),
  get: (id: number) => api.get<Company>(`/companies/${id}`).then((r) => r.data),
  update: (id: number, payload: UpdateCompanyRequest) => api.patch<Company>(`/companies/${id}`, payload).then((r) => r.data),
  deactivate: (id: number) => api.post<Company>(`/companies/${id}/deactivate`).then((r) => r.data),
  reactivate: (id: number) => api.post<Company>(`/companies/${id}/reactivate`).then((r) => r.data),
};

export const companyUnitsApi = {
  list: (companyId: number, params: PageParams & { city?: string; state?: string }) =>
    api.get<PaginatedItems<CompanyUnit>>(`/companies/${companyId}/units`, { params }).then((r) => r.data),
  get: (companyId: number, unitId: number) => api.get<CompanyUnit>(`/companies/${companyId}/units/${unitId}`).then((r) => r.data),
};

export const projectUnitsApi = {
  list: (projectId: number) => api.get<ProjectUnitListResponse>(`/projects/${projectId}/units`).then((r) => r.data),
  assign: (projectId: number, companyUnitId: number) =>
    api.post<ProjectUnit>(`/projects/${projectId}/units`, { company_unit_id: companyUnitId }).then((r) => r.data),
  remove: (projectId: number, companyUnitId: number) =>
    api.post<ProjectUnit>(`/projects/${projectId}/units/${companyUnitId}/remove`).then((r) => r.data),
};

export const exportJobsApi = {
  /** `itemFilters`: só na exportação de itens, com os filtros da lista (exporta o que a lista mostra). */
  create: (projectId: number, type: ExportJobType, itemFilters?: Record<string, string | number | undefined>) =>
    api.post<ExportJob>(`/projects/${projectId}/export-jobs`, { type, ...(itemFilters ? { item_filters: itemFilters } : {}) }).then((r) => r.data),
  list: (projectId: number, params: PageParams & { type?: ExportJobType | ''; status?: ExportJobStatus | ''; requested_by_id?: number; date_from?: string; date_to?: string }) =>
    api.get<PaginatedItems<ExportJob>>(`/projects/${projectId}/export-jobs`, { params }).then((r) => r.data),
  get: (projectId: number, jobId: number) => api.get<ExportJob>(`/projects/${projectId}/export-jobs/${jobId}`).then((r) => r.data),
  downloadUrl: (projectId: number, jobId: number) => api.post<ExportJobDownloadUrlResponse>(`/projects/${projectId}/export-jobs/${jobId}/download-url`).then((r) => r.data),
  download: (authenticatedUrl: string) => {
    const url = authenticatedUrl.startsWith('/api/v1/') ? authenticatedUrl.slice('/api/v1'.length) : authenticatedUrl;
    return api.get<Blob>(url, { responseType: 'blob' }).then((r) => r.data);
  },
  cancel: (projectId: number, jobId: number) => api.post<ExportJob>(`/projects/${projectId}/export-jobs/${jobId}/cancel`).then((r) => r.data),
  retry: (projectId: number, jobId: number) => api.post<ExportJob>(`/projects/${projectId}/export-jobs/${jobId}/retry`).then((r) => r.data),
};

export const projectsApi = {
  options: (
    purpose: "create" | "edit" | "filter",
    params: {
      organization_id?: number;
      resource?: "companies" | "users";
      search?: string;
      page?: number;
      page_size?: number;
      selected_id?: number;
    },
  ) =>
    api
      .get<
        import("@/types/api").ProjectOptionPage
      >(`/projects/${purpose === "create" ? "creation-options" : purpose === "edit" ? "edit-options" : "company-options"}`, { params })
      .then((r) => r.data),
  history: (id: number, page = 1) =>
    api
      .get<
        PaginatedItems<import("@/types/api").ProjectHistoryEntry>
      >(`/projects/${id}/history`, { params: { page, page_size: 20 } })
      .then((r) => r.data),
  list: (params: PageParams) =>
    api
      .get<
        PaginatedItems<Project> & {
          status_counts?: Partial<
            Record<import("@/types/api").ProjectStatus, number>
          >;
        }
      >("/projects", { params })
      .then((r) => r.data),
  create: (payload: CreateProjectRequest) =>
    api.post<Project>("/projects", payload).then((r) => r.data),
  /** Cria o projeto e o contrato juntos (dados comerciais do cadastro). */
  createWithContract: (payload: {
    project: CreateProjectRequest;
    contract: Record<string, unknown>;
  }) =>
    api
      .post<{ project: Project; contract_id: number }>(
        "/projects/with-contract",
        payload,
      )
      .then((r) => r.data),
  get: (id: number) => api.get<Project>(`/projects/${id}`).then((r) => r.data),
  /** Edição do cadastro numa única transação: projeto, contrato, aditivo e unidades. */
  updateRegistration: (id: number, payload: import("@/types/api").ProjectRegistrationUpdate) =>
    api.patch<{ project: Project; contract_id: number | null }>(`/projects/${id}/registration`, payload).then((r) => r.data),
  update: (id: number, payload: UpdateProjectRequest) =>
    api.patch<Project>(`/projects/${id}`, payload).then((r) => r.data),
  activate: (id: number) =>
    api.post<Project>(`/projects/${id}/activate`).then((r) => r.data),
  pause: (id: number) =>
    api.post<Project>(`/projects/${id}/pause`).then((r) => r.data),
  resume: (id: number) =>
    api.post<Project>(`/projects/${id}/resume`).then((r) => r.data),
  deactivate: (id: number) =>
    api.post<Project>(`/projects/${id}/deactivate`).then((r) => r.data),
  reactivate: (id: number) =>
    api.post<Project>(`/projects/${id}/reactivate`).then((r) => r.data),
  finish: (id: number) =>
    api.post<Project>(`/projects/${id}/finish`).then((r) => r.data),
  cancel: (id: number) =>
    api.post<Project>(`/projects/${id}/cancel`).then((r) => r.data),
  archive: (id: number) =>
    api.post<Project>(`/projects/${id}/archive`).then((r) => r.data),
  summary: (projectId: number) =>
    api
      .get<ProjectSummary>(`/projects/${projectId}/summary`, {
        params: {
          include_financial: true,
          include_imports: true,
          include_exports: true,
          include_recent_activity: true,
        },
      })
      .then((r) => r.data),
  registrationIndicators: (projectId: number) =>
    api
      .get<import("@/features/projects/projectIndicators").ProjectRegistrationIndicators>(
        `/projects/${projectId}/registration-indicators`,
      )
      .then((r) => r.data),
  dashboard: (projectId: number) =>
    api
      .get<ProjectSummary>(`/projects/${projectId}/dashboard`, {
        params: {
          include_financial: true,
          include_imports: true,
          include_exports: true,
          include_recent_activity: true,
        },
      })
      .then((r) => r.data),
  dashboardAnalytics: (projectId: number, params: ProjectDashboardParams) =>
    api
      .get<ProjectDashboardAnalytics>(
        `/projects/${projectId}/dashboard/analytics`,
        { params },
      )
      .then((r) => r.data),
};

export const fieldAgentsApi = {
  context: () => api.get<{ organization_id: number; organization_name: string }>('/field-agents/context').then(r => r.data),
  userOptions: (params: { page: number; page_size: number; search?: string; current_agent_id?: number }) => api.get<import('@/types/api').PaginatedItems<import('@/types/api').FieldAgentAccount>>('/field-agents/user-options', { params }).then(r => r.data),
  projects: (id: number, params: { page: number; page_size: number }) => api.get<import('@/types/api').PaginatedItems<import('@/types/api').FieldAgentProject>>('/field-agents/' + id + '/projects', { params }).then(r => r.data),
  history: (id: number, params: { page: number; page_size: number }) => api.get<import('@/types/api').PaginatedItems<import('@/types/api').FieldAgentHistory>>('/field-agents/' + id + '/history', { params }).then(r => r.data),
  restore: (id: number) => api.post<FieldAgent>('/field-agents/' + id + '/restore').then(r => r.data),
  invite: (id: number, payload: { login: string; email: string }) => api.post<{ invitation_delivery: 'SENT' | 'FAILED' | 'DEVELOPMENT' }>('/field-agents/' + id + '/invite', payload).then(r => r.data),
  resendInvitation: (id: number) => api.post<{ invitation_delivery: 'SENT' | 'FAILED' | 'DEVELOPMENT' }>('/field-agents/' + id + '/resend-invitation').then(r => r.data),
  createTemporaryAccess: (id: number, payload: { login: string; email?: string | null }) => api.post<import('@/types/api').FieldAgentTemporaryPasswordResult>('/field-agents/' + id + '/access/temporary-password', payload).then(r => r.data),
  resetTemporaryAccess: (id: number) => api.post<import('@/types/api').FieldAgentTemporaryPasswordResult>('/field-agents/' + id + '/access/temporary-password/reset').then(r => r.data),
  revokeAccess: (id: number) => api.post<{ field_agent_id: number; access: import('@/types/api').FieldAgentAccess }>('/field-agents/' + id + '/access/revoke').then(r => r.data),
  list: (params: FieldAgentListParams) => api.get<PaginatedItems<FieldAgent>>('/field-agents', { params }).then((r) => r.data),
  create: (payload: CreateFieldAgentRequest) => api.post<FieldAgent>('/field-agents', payload).then((r) => r.data),
  get: (id: number) => api.get<FieldAgent>(`/field-agents/${id}/record`).then((r) => r.data),
  update: (id: number, payload: UpdateFieldAgentRequest) => api.patch<FieldAgent>(`/field-agents/${id}`, payload).then((r) => r.data),
  deactivate: (id: number) => api.post<FieldAgent>(`/field-agents/${id}/deactivate`).then((r) => r.data),
  reactivate: (id: number) => api.post<FieldAgent>(`/field-agents/${id}/reactivate`).then((r) => r.data),
  block: (id: number) => api.post<FieldAgent>(`/field-agents/${id}/block`).then((r) => r.data),
  unblock: (id: number) => api.post<FieldAgent>(`/field-agents/${id}/unblock`).then((r) => r.data),
  delete: (id: number) => api.delete<void>(`/field-agents/${id}`).then((r) => r.data),
  summary: () => api.get<import('@/types/api').FieldAgentSummary>('/field-agents/summary').then((r) => r.data),
  exportFile: (params: Omit<FieldAgentListParams, 'page' | 'page_size'>) =>
    api.get<Blob>('/field-agents/export', { params, responseType: 'blob' }).then((r) => r.data),
  financialUsage: (ids: number[]) =>
    api.get<import('@/types/api').FieldAgentFinancialUsage[]>('/field-agents/financial-usage', { params: { ids: ids.join(',') } }).then((r) => r.data),
  batchDelete: (ids: number[]) =>
    api.post<import('@/types/api').FieldAgentBatchDeleteResult>('/field-agents/batch-delete', { ids }).then((r) => r.data),
  documents: (id: number) =>
    api.get<import('@/types/api').FieldAgentDocument[]>(`/field-agents/${id}/documents`).then((r) => r.data),
  documentUploadUrl: (id: number, payload: { original_name: string; mime_type: string; size_bytes: number; category?: import('@/types/api').FieldAgentDocumentCategory }) =>
    api.post<{ document: import('@/types/api').FieldAgentDocument; upload_url: string; expires_in_seconds: number }>(`/field-agents/${id}/documents/upload-url`, payload).then((r) => r.data),
  confirmDocument: (id: number, documentId: number, payload: { size_bytes: number }) =>
    api.post<import('@/types/api').FieldAgentDocument>(`/field-agents/${id}/documents/${documentId}/confirm-upload`, payload).then((r) => r.data),
  documentDownloadUrl: (id: number, documentId: number) =>
    api.post<{ download_url: string }>(`/field-agents/${id}/documents/${documentId}/download-url`).then((r) => r.data),
  removeDocument: (id: number, documentId: number) =>
    api.post<import('@/types/api').FieldAgentDocument>(`/field-agents/${id}/documents/${documentId}/remove`).then((r) => r.data),
};

export const projectFieldAgentsApi = {
  list: (projectId: number, params: PageParams) =>
    api.get<PaginatedItems<ProjectFieldAgent>>(`/projects/${projectId}/field-agents`, { params }).then((r) => r.data),
  assign: (projectId: number, payload: AssignProjectFieldAgentRequest) =>
    api.post<ProjectFieldAgent>(`/projects/${projectId}/field-agents`, payload).then((r) => r.data),
  update: (projectId: number, assignmentId: number, payload: UpdateProjectFieldAgentRequest) =>
    api.patch<ProjectFieldAgent>(`/projects/${projectId}/field-agents/${assignmentId}`, payload).then((r) => r.data),
  remove: (projectId: number, assignmentId: number) =>
    api.post<ProjectFieldAgent>(`/projects/${projectId}/field-agents/${assignmentId}/remove`).then((r) => r.data),
};

export const inventoryItemsApi = {
  listByProject: (projectId: number, params: PageParams & { old_plate?: string; new_plate?: string; description?: string; unit_text?: string; address_text?: string; location_text?: string; brand?: string; model?: string; source?: string; created_by_id?: string }) =>
    api.get<PaginatedItems<InventoryItem>>(`/projects/${projectId}/inventory-items`, { params }).then((r) => r.data),
  create: (projectId: number, payload: InventoryItemInput) =>
    api.post<InventoryItem>(`/projects/${projectId}/inventory-items`, payload).then((r) => r.data),
  getByProject: (projectId: number, id: number) =>
    api.get<InventoryItem>(`/projects/${projectId}/inventory-items/${id}`).then((r) => r.data),
  update: (projectId: number, id: number, payload: InventoryItemInput) =>
    api.patch<InventoryItem>(`/projects/${projectId}/inventory-items/${id}`, payload).then((r) => r.data),
  deactivate: (projectId: number, id: number) =>
    api.post<InventoryItem>(`/projects/${projectId}/inventory-items/${id}/deactivate`).then((r) => r.data),
  reactivate: (projectId: number, id: number) =>
    api.post<InventoryItem>(`/projects/${projectId}/inventory-items/${id}/reactivate`).then((r) => r.data),
  history: (projectId: number, id: number, params: { page?: number; page_size?: number } = {}) =>
    api.get<PaginatedItems<InventoryItemHistoryEntry>>(`/projects/${projectId}/inventory-items/${id}/history`, { params }).then((r) => r.data),
  /** Fotos dos itens da lista (mesmos filtros) em ZIP; salva o arquivo no navegador. */
  downloadImagesZip: async (projectId: number, filters: Record<string, string | number | undefined>) => {
    const r = await api.get<Blob>(`/projects/${projectId}/inventory-item-images/zip`, { params: filters, responseType: 'blob', timeout: 0, validateStatus: () => true });
    if (r.status !== 200) {
      // Erro vem como Blob: lê o JSON para mostrar a mensagem da API.
      let body: { message?: string; code?: string } | undefined;
      try { body = JSON.parse(await r.data.text()) as { message?: string; code?: string }; } catch { body = undefined; }
      throw new ApiError(r.status, body);
    }
    const url = URL.createObjectURL(r.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fotos-projeto-${projectId}.zip`;
    link.click();
    URL.revokeObjectURL(url);
    return { images: Number(r.headers['x-images'] ?? 0) };
  },
  /** Edição em massa / renomear valor: prévia (preview) e confirmação com expected_count. */
  bulkUpdate: (projectId: number, payload: BulkUpdateRequest) =>
    api.post<{ affected: number; updated: number; preview: boolean }>(`/projects/${projectId}/inventory-items/bulk-update`, payload).then((r) => r.data),
  /** Valores distintos de uma coluna (filtro por coluna), com a quantidade de itens. */
  columnValues: (projectId: number, column: string) =>
    api.get<{ column: string; truncated: boolean; values: { value: string | null; label: string; count: number }[] }>(`/projects/${projectId}/inventory-items/column-values`, { params: { column } }).then((r) => r.data),
  plateReport: (projectId: number, params: { from?: number; to?: number } = {}) =>
    api.get<PlateReport>(`/projects/${projectId}/inventory-items/plate-report`, { params }).then((r) => r.data),
  listGlobal: (params: PageParams & { project_id?: number; old_plate?: string; new_plate?: string; description?: string }) =>
    api.get<PaginatedItems<InventoryItem>>('/inventory-items', { params }).then((r) => r.data),
  getGlobal: (id: number) => api.get<InventoryItem>(`/inventory-items/${id}`).then((r) => r.data),
};

export const inventoryItemImagesApi = {
  list: (projectId: number, itemId: number, params: PageParams) =>
    api.get<PaginatedItems<InventoryItemImage>>(`/projects/${projectId}/inventory-items/${itemId}/images`, { params }).then((r) => r.data),
  createUploadUrl: (projectId: number, itemId: number, payload: CreateInventoryItemImageUploadRequest) =>
    api.post<InventoryItemImageUploadUrlResponse>(`/projects/${projectId}/inventory-items/${itemId}/images/upload-url`, payload).then((r) => r.data),
  get: (projectId: number, itemId: number, imageId: number) =>
    api.get<InventoryItemImage>(`/projects/${projectId}/inventory-items/${itemId}/images/${imageId}`).then((r) => r.data),
  confirmUpload: (projectId: number, itemId: number, imageId: number, payload?: ConfirmInventoryItemImageUploadRequest) =>
    api.post<InventoryItemImage>(`/projects/${projectId}/inventory-items/${itemId}/images/${imageId}/confirm-upload`, payload ?? {}).then((r) => r.data),
  downloadUrl: (projectId: number, itemId: number, imageId: number) =>
    api.post<InventoryItemImageDownloadUrlResponse>(`/projects/${projectId}/inventory-items/${itemId}/images/${imageId}/download-url`).then((r) => r.data),
  remove: (projectId: number, itemId: number, imageId: number) =>
    api.post<InventoryItemImage>(`/projects/${projectId}/inventory-items/${itemId}/images/${imageId}/remove`).then((r) => r.data),
};

export const accountingItemsApi = {
  list: (projectId: number, params: PageParams & { plate?: string; base_code?: string; investor_code?: string; description?: string; status?: InventoryAccountingItemStatus | string }) =>
    api.get<PaginatedItems<InventoryAccountingItem>>(`/projects/${projectId}/inventory-accounting-items`, { params }).then((r) => r.data),
  get: (projectId: number, id: number) =>
    api.get<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}`).then((r) => r.data),
  update: (projectId: number, id: number, payload: InventoryAccountingItemInput) =>
    api.patch<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}`, payload).then((r) => r.data),
  link: (projectId: number, id: number, inventoryItemId: number) =>
    api.post<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}/link`, { inventory_item_id: inventoryItemId }).then((r) => r.data),
  unlink: (projectId: number, id: number) =>
    api.post<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}/unlink`).then((r) => r.data),
  deactivate: (projectId: number, id: number) =>
    api.post<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}/deactivate`).then((r) => r.data),
  reactivate: (projectId: number, id: number) =>
    api.post<InventoryAccountingItem>(`/projects/${projectId}/inventory-accounting-items/${id}/reactivate`).then((r) => r.data),
  classify: (projectId: number, ids: number[], classification: string | null) =>
    api.post<{ updated: number; classification: string | null }>(`/projects/${projectId}/inventory-accounting-items/classification`, { ids, classification }).then((r) => r.data),
};

export const accountingImportsApi = {
  /** Baixa o modelo de planilha da base contábil. */
  downloadTemplate: async (projectId: number) => {
    const r = await api.get<Blob>(`/projects/${projectId}/accounting-imports/template`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'modelo-base-contabil.xlsx';
    link.click();
    URL.revokeObjectURL(url);
  },
  importFile: (projectId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api
      .post<AccountingImportBatch>(`/projects/${projectId}/accounting-imports`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then((r) => r.data);
  },
  list: (projectId: number, params: PageParams) =>
    api.get<PaginatedItems<AccountingImportBatch>>(`/projects/${projectId}/accounting-imports`, { params }).then((r) => r.data),
  get: (projectId: number, batchId: number) =>
    api.get<AccountingImportBatch>(`/projects/${projectId}/accounting-imports/${batchId}`).then((r) => r.data),
  errors: (projectId: number, batchId: number) =>
    api.get<{ items: AccountingImportError[] }>(`/projects/${projectId}/accounting-imports/${batchId}/errors`).then((r) => r.data),
};

export const pendingIssuesApi = {
  list: (projectId: number, params: PageParams & {
    type?: InventoryPendingIssueType | string;
    status?: InventoryPendingIssueStatus | string;
    severity?: InventoryPendingIssueSeverity | string;
    inventory_item_id?: number;
    accounting_item_id?: number;
    plate?: string;
  }) => api.get<PaginatedItems<InventoryPendingIssue>>(`/projects/${projectId}/pending-issues`, { params }).then((r) => r.data),
  create: (projectId: number, payload: CreateInventoryPendingIssueRequest) =>
    api.post<InventoryPendingIssue>(`/projects/${projectId}/pending-issues`, payload).then((r) => r.data),
  get: (projectId: number, id: number) =>
    api.get<InventoryPendingIssue>(`/projects/${projectId}/pending-issues/${id}`).then((r) => r.data),
  update: (projectId: number, id: number, payload: InventoryPendingIssueInput) =>
    api.patch<InventoryPendingIssue>(`/projects/${projectId}/pending-issues/${id}`, payload).then((r) => r.data),
  resolve: (projectId: number, id: number, payload: ResolveInventoryPendingIssueRequest) =>
    api.post<InventoryPendingIssue>(`/projects/${projectId}/pending-issues/${id}/resolve`, payload).then((r) => r.data),
  ignore: (projectId: number, id: number, payload: ResolveInventoryPendingIssueRequest) =>
    api.post<InventoryPendingIssue>(`/projects/${projectId}/pending-issues/${id}/ignore`, payload).then((r) => r.data),
  cancel: (projectId: number, id: number) =>
    api.post<InventoryPendingIssue>(`/projects/${projectId}/pending-issues/${id}/cancel`).then((r) => r.data),
  generate: (projectId: number) =>
    api.post<GenerateInventoryPendingIssuesResponse>(`/projects/${projectId}/pending-issues/generate`).then((r) => r.data),
};

export const paymentsApi = {
  list: (projectId: number, params: PageParams & {
    field_agent_id?: number;
    status?: PaymentStatus | string;
    state?: string;
    start_date?: string;
    end_date?: string;
    payment_date?: string;
  }) => api.get<PaginatedItems<FieldAgentPayment>>(`/projects/${projectId}/payments`, { params }).then((r) => r.data),
  create: (projectId: number, payload: PaymentInput) =>
    api.post<FieldAgentPayment>(`/projects/${projectId}/payments`, payload).then((r) => r.data),
  get: (projectId: number, id: number) =>
    api.get<FieldAgentPayment>(`/projects/${projectId}/payments/${id}`).then((r) => r.data),
  update: (projectId: number, id: number, payload: PaymentInput) =>
    api.patch<FieldAgentPayment>(`/projects/${projectId}/payments/${id}`, payload).then((r) => r.data),
  approve: (projectId: number, id: number) =>
    api.post<FieldAgentPayment>(`/projects/${projectId}/payments/${id}/approve`).then((r) => r.data),
  markAsPaid: (projectId: number, id: number, payload?: MarkAsPaidRequest) =>
    api.post<FieldAgentPayment>(`/projects/${projectId}/payments/${id}/mark-as-paid`, payload ?? {}).then((r) => r.data),
  cancel: (projectId: number, id: number) =>
    api.post<FieldAgentPayment>(`/projects/${projectId}/payments/${id}/cancel`).then((r) => r.data),
  summary: (projectId: number) =>
    api.get<PaymentSummary>(`/projects/${projectId}/payments/summary`).then((r) => r.data),
};

export const expensesApi = {
  list: (projectId: number, params: PageParams & {
    field_agent_id?: number;
    status?: ExpenseStatus | string;
    start_date?: string;
    end_date?: string;
  }) => api.get<PaginatedItems<Expense>>(`/projects/${projectId}/expenses`, { params }).then((r) => r.data),
  create: (projectId: number, payload: ExpenseInput) =>
    api.post<Expense>(`/projects/${projectId}/expenses`, payload).then((r) => r.data),
  get: (projectId: number, id: number) =>
    api.get<Expense>(`/projects/${projectId}/expenses/${id}`).then((r) => r.data),
  update: (projectId: number, id: number, payload: ExpenseInput) =>
    api.patch<Expense>(`/projects/${projectId}/expenses/${id}`, payload).then((r) => r.data),
  approve: (projectId: number, id: number) =>
    api.post<Expense>(`/projects/${projectId}/expenses/${id}/approve`).then((r) => r.data),
  reject: (projectId: number, id: number, payload: RejectExpenseRequest) =>
    api.post<Expense>(`/projects/${projectId}/expenses/${id}/reject`, payload).then((r) => r.data),
  markAsPaid: (projectId: number, id: number) =>
    api.post<Expense>(`/projects/${projectId}/expenses/${id}/mark-as-paid`).then((r) => r.data),
  cancel: (projectId: number, id: number) =>
    api.post<Expense>(`/projects/${projectId}/expenses/${id}/cancel`).then((r) => r.data),
};

export const expenseAttachmentsApi = {
  createUploadUrl: (projectId: number, expenseId: number, payload: CreateExpenseAttachmentUploadRequest) =>
    api.post<ExpenseAttachmentUploadUrlResponse>(`/projects/${projectId}/expenses/${expenseId}/attachments/upload-url`, payload).then((r) => r.data),
  confirmUpload: (projectId: number, expenseId: number, attachmentId: number, payload?: ConfirmExpenseAttachmentUploadRequest) =>
    api.post<ExpenseAttachment>(`/projects/${projectId}/expenses/${expenseId}/attachments/${attachmentId}/confirm-upload`, payload ?? {}).then((r) => r.data),
  list: (projectId: number, expenseId: number) =>
    api.get<ExpenseAttachment[]>(`/projects/${projectId}/expenses/${expenseId}/attachments`).then((r) => r.data),
  downloadUrl: (projectId: number, expenseId: number, attachmentId: number) =>
    api.post<ExpenseAttachmentDownloadUrlResponse>(`/projects/${projectId}/expenses/${expenseId}/attachments/${attachmentId}/download-url`).then((r) => r.data),
  remove: (projectId: number, expenseId: number, attachmentId: number) =>
    api.post<ExpenseAttachment>(`/projects/${projectId}/expenses/${expenseId}/attachments/${attachmentId}/remove`).then((r) => r.data),
};

export const importSessionsApi = {
  list: (projectId: number, params: PageParams & { status?: ImportSessionStatus | string }) =>
    api.get<PaginatedItems<ImportSession>>(`/projects/${projectId}/import-sessions`, { params }).then((r) => r.data),
  create: (projectId: number, payload: ImportSessionInput) =>
    api.post<ImportSession>(`/projects/${projectId}/import-sessions`, payload).then((r) => r.data),
  get: (projectId: number, sessionId: number) =>
    api.get<ImportSession>(`/projects/${projectId}/import-sessions/${sessionId}`).then((r) => r.data),
  getByUuid: (projectId: number, sessionUuid: string) =>
    api.get<ImportSession>(`/projects/${projectId}/import-sessions/by-uuid/${sessionUuid}`).then((r) => r.data),
  finish: (projectId: number, sessionId: number) =>
    api.post<ImportSession>(`/projects/${projectId}/import-sessions/${sessionId}/finish`).then((r) => r.data),
  cancel: (projectId: number, sessionId: number) =>
    api.post<ImportSession>(`/projects/${projectId}/import-sessions/${sessionId}/cancel`).then((r) => r.data),
  retry: (projectId: number, sessionId: number) =>
    api.post<ImportSession>(`/projects/${projectId}/import-sessions/${sessionId}/retry`).then((r) => r.data),
  createPayload: (projectId: number, sessionId: number, payload: ImportPayloadInput) =>
    api.post<ImportPayload>(`/projects/${projectId}/import-sessions/${sessionId}/payloads`, payload).then((r) => r.data),
  payloads: (projectId: number, sessionId: number, params: PageParams) =>
    api.get<PaginatedItems<ImportPayload>>(`/projects/${projectId}/import-sessions/${sessionId}/payloads`, { params }).then((r) => r.data),
  getPayload: (projectId: number, sessionId: number, payloadId: number) =>
    api.get<ImportPayload>(`/projects/${projectId}/import-sessions/${sessionId}/payloads/${payloadId}`).then((r) => r.data),
  reprocessPayload: (projectId: number, sessionId: number, payloadId: number) =>
    api.post<ImportPayload>(`/projects/${projectId}/import-sessions/${sessionId}/payloads/${payloadId}/reprocess`).then((r) => r.data),
  sessionErrors: (projectId: number, sessionId: number, params: PageParams) =>
    api.get<PaginatedItems<ImportPayloadError>>(`/projects/${projectId}/import-sessions/${sessionId}/errors`, { params }).then((r) => r.data),
  payloadErrors: (projectId: number, sessionId: number, payloadId: number, params: PageParams) =>
    api.get<PaginatedItems<ImportPayloadError>>(`/projects/${projectId}/import-sessions/${sessionId}/payloads/${payloadId}/errors`, { params }).then((r) => r.data),
  createFileUploadUrl: (projectId: number, sessionId: number, payload: CreateImportFileUploadRequest) =>
    api.post<ImportFileUploadUrlResponse>(`/projects/${projectId}/import-sessions/${sessionId}/files/upload-url`, payload).then((r) => r.data),
  confirmFileUpload: (projectId: number, sessionId: number, fileId: number, payload?: ConfirmImportFileUploadRequest) =>
    api.post<ImportFile>(`/projects/${projectId}/import-sessions/${sessionId}/files/${fileId}/confirm-upload`, payload ?? {}).then((r) => r.data),
  files: (projectId: number, sessionId: number) =>
    api.get<ImportFile[]>(`/projects/${projectId}/import-sessions/${sessionId}/files`).then((r) => r.data),
  fileDownloadUrl: (projectId: number, sessionId: number, fileId: number) =>
    api.post<ImportFileDownloadUrlResponse>(`/projects/${projectId}/import-sessions/${sessionId}/files/${fileId}/download-url`).then((r) => r.data),
  importPhysicalObservations: (projectId: number, sessionId: number, payload: { file: File; payload_number: number; idempotency_key: string }) => {
    const form = new FormData();
    form.append('file', payload.file);
    form.append('payload_number', String(payload.payload_number));
    form.append('idempotency_key', payload.idempotency_key);
    return api.post<ImportPayload>(`/projects/${projectId}/import-sessions/${sessionId}/physical-observations/import`, form).then((r) => r.data);
  },
};

export const inventoryOperationsApi = {
  listSessions: (projectId: number, params: PageParams & { status?: InventorySessionStatus | '' }) =>
    api.get<PaginatedItems<InventorySession>>(`/projects/${projectId}/inventory-sessions`, { params }).then((r) => r.data),
  createSession: (projectId: number, payload: { name: string; metadata?: Record<string, unknown> }) =>
    api.post<InventorySession>(`/projects/${projectId}/inventory-sessions`, payload).then((r) => r.data),
  getSession: (projectId: number, sessionId: number) =>
    api.get<InventorySessionDetail>(`/projects/${projectId}/inventory-sessions/${sessionId}`).then((r) => r.data),
  listRounds: (projectId: number, sessionId: number, params: PageParams & { status?: InventoryRoundStatus | ''; type?: InventoryRoundKind | '' }) =>
    api.get<PaginatedItems<InventoryRound>>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds`, { params }).then((r) => r.data),
  startSession: (projectId: number, sessionId: number) =>
    api.post<InventorySessionStartResponse>(`/projects/${projectId}/inventory-sessions/${sessionId}/start`).then((r) => r.data),
  finishSession: (projectId: number, sessionId: number) =>
    api.post<InventorySession>(`/projects/${projectId}/inventory-sessions/${sessionId}/finish`).then((r) => r.data),
  cancelSession: (projectId: number, sessionId: number, payload: { reason: string }) =>
    api.post<InventorySession>(`/projects/${projectId}/inventory-sessions/${sessionId}/cancel`, payload).then((r) => r.data),
  requestReinventory: (projectId: number, sessionId: number, payload: { inventory_item_id: number; reason: string }) =>
    api.post<InventoryRound>(`/projects/${projectId}/inventory-sessions/${sessionId}/reinventory`, payload).then((r) => r.data),
  createObservation: (projectId: number, sessionId: number, roundId: number, payload: CreateInventoryObservationRequest) =>
    api.post<InventoryObservation>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/observations`, payload).then((r) => r.data),
  finishRound: (projectId: number, sessionId: number, roundId: number) =>
    api.post(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/finish`).then((r) => r.data),
  listObservations: (projectId: number, sessionId: number, params: PageParams & { round_id?: number; inventory_item_id?: number; field_agent_id?: number }) =>
    api.get<PaginatedItems<InventoryObservation>>(`/projects/${projectId}/inventory-sessions/${sessionId}/observations`, { params }).then((r) => r.data),
  createEvidenceUploadUrl: (projectId: number, sessionId: number, roundId: number, observationId: number, payload: CreateInventoryEvidenceUploadRequest) =>
    api.post<InventoryEvidenceUploadUrlResponse>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/observations/${observationId}/evidence/upload-url`, payload).then((r) => r.data),
  confirmEvidenceUpload: (projectId: number, sessionId: number, roundId: number, observationId: number, evidenceId: number, payload?: ConfirmInventoryEvidenceUploadRequest) =>
    api.post<InventoryEvidence>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/observations/${observationId}/evidence/${evidenceId}/confirm-upload`, payload ?? {}).then((r) => r.data),
  listEvidence: (projectId: number, sessionId: number, roundId: number, observationId: number, params: PageParams) =>
    api.get<PaginatedItems<InventoryEvidence>>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/observations/${observationId}/evidence`, { params }).then((r) => r.data),
  evidenceDownloadUrl: (projectId: number, sessionId: number, roundId: number, observationId: number, evidenceId: number) =>
    api.post<InventoryEvidenceDownloadUrlResponse>(`/projects/${projectId}/inventory-sessions/${sessionId}/rounds/${roundId}/observations/${observationId}/evidence/${evidenceId}/download-url`).then((r) => r.data),
  reconcile: (projectId: number, sessionId: number) =>
    api.post<InventoryReconciliationRun>(`/projects/${projectId}/inventory-sessions/${sessionId}/reconciliations`).then((r) => r.data),
  listReconciliations: (projectId: number, sessionId: number, params: PageParams & { run_number?: number; status?: ReconciliationStatus | '' }) =>
    api.get<PaginatedItems<InventoryReconciliation>>(`/projects/${projectId}/inventory-sessions/${sessionId}/reconciliations`, { params }).then((r) => r.data),
  consolidate: (projectId: number, sessionId: number, id: number, payload: { decision: ConsolidationDecision; notes?: string | null }) =>
    api.post(`/projects/${projectId}/inventory-sessions/${sessionId}/reconciliations/${id}/consolidate`, payload).then((r) => r.data),
  listValuations: (projectId: number, itemId: number, params: PageParams) =>
    api.get<PaginatedItems<AssetValuation>>(`/projects/${projectId}/inventory-items/${itemId}/valuations`, { params }).then((r) => r.data),
  createValuation: (projectId: number, itemId: number, payload: { source: string; new_value?: string | null; used_value?: string | null; valuation_date: string; notes?: string | null }) =>
    api.post<AssetValuation>(`/projects/${projectId}/inventory-items/${itemId}/valuations`, payload).then((r) => r.data),
  plateHistory: (projectId: number, itemId: number, params: PageParams) =>
    api.get<PaginatedItems<PlateHistoryEntry>>(`/projects/${projectId}/inventory-items/${itemId}/plate-history`, { params }).then((r) => r.data),
};

export const expenseAccountabilitiesApi = {
  list: (projectId: number, params: PageParams & { field_agent_id?: number; status?: ExpenseAccountabilityStatus | ''; period_start?: string; period_end?: string }) =>
    api.get<PaginatedItems<ExpenseAccountability>>(`/projects/${projectId}/expense-accountabilities`, { params }).then((r) => r.data),
  create: (projectId: number, payload: { field_agent_id: number; period_start: string; period_end: string; notes?: string }) =>
    api.post<ExpenseAccountability>(`/projects/${projectId}/expense-accountabilities`, payload).then((r) => r.data),
  get: (projectId: number, id: number) => api.get<ExpenseAccountability>(`/projects/${projectId}/expense-accountabilities/${id}`).then((r) => r.data),
  addExpense: (projectId: number, id: number, expenseId: number) =>
    api.post<ExpenseAccountability>(`/projects/${projectId}/expense-accountabilities/${id}/expenses`, { expense_id: expenseId }).then((r) => r.data),
  close: (projectId: number, id: number) => api.post<ExpenseAccountability>(`/projects/${projectId}/expense-accountabilities/${id}/close`).then((r) => r.data),
  listInstallments: (projectId: number, expenseId: number, params: PageParams) =>
    api.get<PaginatedItems<ExpenseInstallment>>(`/projects/${projectId}/expenses/${expenseId}/installments`, { params }).then((r) => r.data),
  generateInstallments: (projectId: number, expenseId: number, payload: { count: number; first_due_date: string; origin?: string }) =>
    api.post<ExpenseInstallment[]>(`/projects/${projectId}/expenses/${expenseId}/installments/generate`, payload).then((r) => r.data),
};

export const catalogAssetsApi = {
  list: (params: PageParams & { search?: string; status?: string; category?: string }) =>
    api.get<PaginatedItems<CatalogAsset>>('/catalog-assets', { params }).then((r) => r.data),
  create: (payload: { organization_id: number; description: string; category?: string | null }) =>
    api.post<CatalogAsset>('/catalog-assets', payload).then((r) => r.data),
  update: (id: number, payload: { description?: string; category?: string | null }) =>
    api.patch<CatalogAsset>(`/catalog-assets/${id}`, payload).then((r) => r.data),
  deactivate: (id: number) => api.post<CatalogAsset>(`/catalog-assets/${id}/deactivate`).then((r) => r.data),
  reactivate: (id: number) => api.post<CatalogAsset>(`/catalog-assets/${id}/reactivate`).then((r) => r.data),
};
