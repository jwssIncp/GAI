export type ErrorCode = string;

export type ApiValidationDetail = { field: string; message: string };

export type ApiErrorResponse = {
  code: ErrorCode;
  message: string | string[];
  details?: unknown;
};

export type PageParams = {
  page?: number;
  page_size?: number;
  search?: string;
  status?: string;
  organization_id?: number;
  company_id?: number;
};

export type PaginatedItems<T> = {
  items: T[];
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
};

export type MetaPaginated<T> = {
  data: T[];
  meta: {
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
  };
};

export type NormalizedPage<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

export type RoleType = 'SYSTEM' | 'ORGANIZATION';
export type SystemRoleKey = 'PLATFORM_ADMIN' | 'ORG_ADMIN' | 'ORG_USER';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED' | 'BLOCKED' | 'PENDING_ACTIVATION';

export type RoleAssignment = {
  assignment_id: number;
  role_id: number;
  role_key?: SystemRoleKey | string | null;
  role_name: string;
  role_type: RoleType;
  organization_id?: number | null;
  assigned_at: string;
};

export type EffectivePermission = {
  key: string;
  scope: 'PLATFORM' | 'ORGANIZATION';
};

export type CurrentUser = {
  full_name?: string | null;
  must_change_password?: boolean;
  id: number;
  login: string;
  email: string;
  status: UserStatus;
  organization_id?: number | null;
  /** Nome de exibição da organização (nome fantasia ou razão social); null sem organização. */
  organization_name?: string | null;
  role_assignments: RoleAssignment[];
  /** Omitted only by older API versions. An empty array means no grants. */
  permissions?: EffectivePermission[];
  /** Validade da sessão web já estendida pelo uso (só no GET /auth/me). */
  session_expires_at?: string | null;
};

export type LoginRequest = { identifier: string; password: string };
export type LoginResponse = { access_token: string; expires_at: string; user: CurrentUser };

export type OrganizationStatus = 'ACTIVE' | 'INACTIVE';
export type Organization = {
  id: number;
  legal_name: string;
  trade_name?: string | null;
  cnpj: string;
  contact_email?: string | null;
  contact_phone?: string | null;
  status: OrganizationStatus;
  created_at: string;
  updated_at: string;
};
export type CreateOrganizationRequest = {
  legal_name: string;
  trade_name?: string | null;
  cnpj: string;
  contact_email?: string | null;
  contact_phone?: string | null;
  status?: OrganizationStatus;
};

export type UpdateOrganizationRequest = {
  legal_name?: string;
  trade_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
};

export type OrganizationListParams = PageParams & {
  status?: OrganizationStatus;
};

export type User = CurrentUser & { created_at: string; updated_at: string; phone?: string | null; job_title?: string | null; organization_name?: string | null; last_login_at?: string | null; locked_until?: string | null; invitation_delivery?: 'SENT' | 'FAILED' | 'DEVELOPMENT' };
export type CreateUserRequest = {
  full_name: string;
  login: string;
  email: string;
  password?: string;
  phone?: string | null;
  job_title?: string | null;
  organization_id?: number | null;
  role_ids: number[];
  activation_method: 'INVITATION' | 'TEMPORARY_PASSWORD';
};
export type UpdateUserRequest = Partial<Omit<CreateUserRequest, 'password' | 'activation_method'>>;

export type Permission = {
  id: number;
  key: string;
  resource: string;
  action: string;
  scope: 'PLATFORM' | 'ORGANIZATION';
  description: string;
};

export type OrgRole = {
  id: number;
  organization_id: number;
  name: string;
  description?: string | null;
  is_active: boolean;
  permissions: Permission[];
  created_at: string;
  updated_at: string;
};

export type AccessProfile = {
  id: number;
  key: SystemRoleKey | null;
  type: RoleType;
  organization_id: number | null;
  name: string;
  description: string | null;
  user_count: number;
  permission_count: number;
  access_areas: string[];
  administrative: boolean;
  editable: boolean;
};

export type CompanyStatus = 'active' | 'inactive' | 'blocked';
export type Company = {
  id: number;
  organization_id: number;
  name: string;
  corporate_name?: string | null;
  document?: string | null;
  state_registration?: string | null;
  municipal_registration?: string | null;
  email?: string | null;
  phone?: string | null;
  zipcode?: string | null;
  address?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  status: CompanyStatus;
  metadata?: Record<string, unknown> | null;
  created_by_id?: number | null;
  updated_by_id?: number | null;
  /** Só no detalhe: nomes para exibição (nulo = removido). */
  organization_name?: string | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
};
export type CreateCompanyRequest = {
  status?: CompanyStatus;
  organization_id?: number;
  name: string;
  corporate_name?: string | null;
  document?: string | null;
  state_registration?: string | null;
  municipal_registration?: string | null;
  email?: string | null;
  phone?: string | null;
  zipcode?: string | null;
  address?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type UpdateCompanyRequest = Partial<Omit<CreateCompanyRequest, 'organization_id'>>;

export type ProjectStatus =
  | "draft"
  | "active"
  | "paused"
  | "inactive"
  | "finished"
  | "cancelled"
  | "archived";
export type ProjectLifecycleAction =
  | "activate"
  | "pause"
  | "resume"
  | "finish"
  | "cancel"
  | "archive";
export type ProjectAvailableAction = {
  action: ProjectLifecycleAction;
  permission: string;
};
export type ProjectType =
  | "inventory"
  | "valuation"
  | "inventory_valuation"
  | "reconciliation"
  | "regularization"
  | "other";
export type ProjectRegistrationFields = {
  project_type?: ProjectType | null;
  responsible_user_id?: number | null;
  planning_responsible_user_id?: number | null;
  planning_notes?: string | null;
  /** Motivo de o projeto seguir em aberto ("Motivo (se em aberto)"). */
  open_reason?: ProjectOpenReason | null;
};
export type ProjectOpenReason =
  | 'field_planning'
  | 'field'
  | 'reconciliation_valuation'
  | 'client_sanitation'
  | 'report_draft'
  | 'report_final';
export type ProjectOptionPage = {
  organization_id: number;
  items: Array<{ id: number; name: string }>;
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
};
export type ProjectHistoryEntry = {
  id: number;
  project_id: number;
  operation: string;
  performed_by: number | null;
  /** Nome de quem fez a alteração (nulo = usuário removido). */
  performed_by_name?: string | null;
  created_at: string;
  changes: Record<string, { before: unknown; after: unknown }>;
};
/** Resumo comercial do projeto na listagem (só para quem lê contratos). */
export type ProjectContractSummary = {
  count: number;
  numbers: string[];
  contracted_on: string | null;
  segments: string[];
  currency: string | null;
  current_value: string | null;
  missing_value: number;
  estimated_assets: number | null;
  recurring: boolean | null;
  services: string[];
};
export type Project = ProjectRegistrationFields & {
  /** Ausente quando o perfil não lê contratos; nulo quando o projeto não tem contrato. */
  contract?: ProjectContractSummary | null;
  /** Gerado pelo sistema na criação; não é informado nem editado. */
  code?: string | null;
  company_name?: string | null;
  responsible_user_name?: string | null;
  planning_responsible_user_name?: string | null;
  /** Quem cadastrou o projeto ("Responsável pelo lançamento"). */
  created_by_name?: string | null;
  id: number;
  organization_id: number;
  company_id?: number | null;
  name: string;
  description?: string | null;
  status: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  finished_at?: string | null;
  settings?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  created_by_id?: number | null;
  updated_by_id?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  available_actions?: ProjectAvailableAction[];
};
export type CreateProjectRequest = ProjectRegistrationFields & {
  organization_id?: number;
  company_id: number;
  /** Unidades da empresa vinculadas já na criação (exige project-units:assign). */
  units?: ProjectUnitInput[];
  name: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  settings?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

export type UpdateProjectRequest = ProjectRegistrationFields & {
  expected_updated_at?: string;
  name?: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
};

export type CompanyUnitStatus = 'active' | 'inactive';
export type CompanyUnit = {
  id: number;
  organization_id: number;
  company_id: number;
  name: string;
  code?: string | null;
  status: CompanyUnitStatus;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type ProjectUnit = {
  id: number;
  organization_id: number;
  project_id: number;
  company_unit_id: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  company_unit?: CompanyUnit;
  unit?: CompanyUnit;
  company_unit_name?: string;
  company_unit_code?: string | null;
  /** Quantidade de itens desta unidade no projeto. */
  estimated_assets?: number | null;
};

/** Corpo de PATCH /projects/:id/registration (edição do cadastro numa transação). */
export type ProjectRegistrationUpdate = {
  project: UpdateProjectRequest;
  /** Sem id: cria o contrato do projeto. */
  contract?: { id?: number; revision?: number; data: Record<string, unknown> };
  /** Motivo da alteração do contrato ou do aditivo (mín. 5 caracteres). */
  reason?: string;
  amendment?: { value_delta: string; dated_on: string; installments?: number };
  /** Conjunto final de unidades do projeto. */
  units?: ProjectUnitInput[];
};

/** Unidade escolhida no cadastro, com a quantidade de itens dela. */
export type ProjectUnitInput = {
  company_unit_id: number;
  estimated_assets?: number | null;
};

export type ProjectUnitListResponse = {
  items: ProjectUnit[];
};

export type ExportJobType =
  | 'valuation_batches_xlsx'
  | 'inventory_items_xlsx'
  | 'inventory_items_valuation_xlsx'
  | 'reconciliation_xlsx'
  | 'inventory_accounting_items_xlsx'
  | 'pending_issues_xlsx'
  | 'payments_xlsx'
  | 'expenses_xlsx'
  | 'project_backup_xlsx';
export type ExportJobStatus = 'pending' | 'processing' | 'finished' | 'failed' | 'cancelled' | 'expired';
export type ExportJob = {
  id: number;
  organization_id: number;
  project_id: number;
  type: ExportJobType;
  status: ExportJobStatus;
  file_name?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  checksum?: string | null;
  requested_by_id: number | null;
  retry_of_id?: number | null;
  attempt_count: number;
  requested_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  expires_at?: string | null;
  error_code?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
};
export type ExportJobDownloadUrlResponse = {
  job: ExportJob;
  download_url: string;
  expires_in_seconds: number;
  requires_authentication: true;
};

export type ProjectSummaryProject = {
  id: number;
  name: string;
  status: ProjectStatus;
  organization_id: number;
  start_date?: string | null;
  end_date?: string | null;
  created_at: string;
};
export type ProjectInventorySummary = {
  total_items: number;
  evaluated_items: number;
  pending_items: number;
  divergent_items: number;
  not_found_items: number;
  duplicated_items: number;
  removed_items: number;
  inactive_items: number;
  progress_percentage: number;
};
export type ProjectImagesSummary = {
  total_images: number;
  uploaded_images: number;
  pending_upload_images: number;
  removed_images: number;
};
export type ProjectAccountingSummary = {
  total_accounting_items: number;
  matched_accounting_items: number;
  divergent_accounting_items: number;
  not_found_accounting_items: number;
  ignored_accounting_items: number;
  /** Última execução da conciliação do projeto (nulo: nunca executada) e contagens dela. */
  latest_reconciliation_run?: number | null;
  reconciled_items?: number;
  physical_surplus_items?: number;
  accounting_surplus_items?: number;
  duplicate_items?: number;
  consolidated_items?: number;
  /** Valor residual (texto decimal); nulo quando nenhuma linha informa. */
  total_residual_value?: string | null;
  residual_missing_items?: number;
  reconciled_residual_value?: string | null;
  accounting_surplus_residual_value?: string | null;
};
export type ProjectPendingIssuesSummary = {
  total_pending_issues: number;
  open_pending_issues: number;
  in_review_pending_issues: number;
  resolved_pending_issues: number;
  ignored_pending_issues: number;
  cancelled_pending_issues: number;
  critical_pending_issues: number;
  high_pending_issues: number;
  medium_pending_issues: number;
  low_pending_issues: number;
};
export type ProjectFieldAgentsSummary = {
  total_field_agents: number;
  active_field_agents: number;
  inactive_field_agents: number;
  finished_field_agents: number;
};
export type ProjectFinancialSummary = {
  total_payments: number;
  pending_payments: number;
  /** Diárias em aberto (pendente/aprovado) sem data prevista — lançamentos antigos. */
  payments_without_expected_date?: number;
  approved_payments: number;
  paid_payments: number;
  cancelled_payments: number;
  total_payment_amount: string;
  total_expenses: number;
  pending_expenses: number;
  approved_expenses: number;
  paid_expenses: number;
  rejected_expenses: number;
  cancelled_expenses: number;
  total_expense_amount: string;
  financial_total_amount: string;
};
export type ProjectImportsSummary = {
  total_import_sessions: number;
  open_import_sessions: number;
  processing_import_sessions: number;
  finished_import_sessions: number;
  failed_import_sessions: number;
  cancelled_import_sessions: number;
  expired_import_sessions: number;
};
export type ProjectExportsSummary = {
  total_export_jobs: number;
  pending_export_jobs: number;
  processing_export_jobs: number;
  finished_export_jobs: number;
  failed_export_jobs: number;
  cancelled_export_jobs: number;
  expired_export_jobs: number;
};
export type ProjectRecentActivitySummary = {
  last_inventory_item_created_at: string | null;
  last_inventory_item_updated_at: string | null;
  last_import_finished_at: string | null;
  last_export_finished_at: string | null;
  last_pending_issue_created_at: string | null;
  last_payment_updated_at: string | null;
};
export type ProjectSummary = {
  project: ProjectSummaryProject;
  inventory: ProjectInventorySummary;
  images: ProjectImagesSummary;
  accounting: ProjectAccountingSummary;
  pending_issues: ProjectPendingIssuesSummary;
  field_agents: ProjectFieldAgentsSummary;
  financial?: ProjectFinancialSummary | null;
  imports?: ProjectImportsSummary | null;
  exports?: ProjectExportsSummary | null;
  recent_activity?: ProjectRecentActivitySummary | null;
};

export type FieldAgentStatus = 'active' | 'inactive' | 'blocked';
export type FieldAgentListParams = PageParams & {
  deletion?: 'current' | 'deleted';
  exclude_project_id?: number;
  status?: FieldAgentStatus;
  state?: string;
  search?: string;
};

export type ProjectDashboardPeriod = '7d' | '30d' | 'month' | 'total' | 'custom';
export type ProjectDashboardGrouping = 'day' | 'week' | 'month';
export type ProjectDashboardParams = {
  period?: ProjectDashboardPeriod;
  date_from?: string;
  date_to?: string;
  grouping?: ProjectDashboardGrouping;
  unit?: string;
  state?: string;
  status?: InventoryItemStatus;
};
export type DashboardAvailability = { available: boolean; reason: string | null };
export type ProjectDashboardUnit = {
  unit: string | null;
  total_items: number;
  inventoried_items: number;
  pending_items: number;
  consolidated_items: number | null;
  completion_percentage: number;
};
export type ProjectDashboardAnalytics = {
  project: {
    id: number;
    name: string;
    status: ProjectStatus;
    organization_id: number;
    company_id: number | null;
  };
  summary: {
    total_items: number;
    inventoried_items: number;
    not_inventoried_items: number;
    consolidated_items: number | null;
    pending_consolidation_items: number | null;
    completion_percentage: number;
    consolidation_percentage: number | null;
    total_sectors: number | null;
    total_units: number;
    total_field_agents: number;
    active_days: number;
    average_items_per_active_day: number;
    inventoried_today: number;
    inventoried_last_7_days: number;
    inventoried_last_30_days: number;
    last_activity_at: string | null;
    estimated_completion_date: string | null;
  };
  timeline: Array<{
    period: string;
    inventoried_items: number;
    moving_average: number;
    cumulative_inventoried_items: number;
    cumulative_consolidated_items: number | null;
    total_items_reference: number;
  }>;
  status_distribution: Array<{
    status: InventoryItemStatus;
    total_items: number;
    percentage: number;
  }>;
  units: ProjectDashboardUnit[];
  geography: Array<{
    state: string;
    total_items: number;
    inventoried_items: number;
    pending_items: number;
    consolidated_items: number | null;
    total_units: number;
    total_sectors: number | null;
    completion_percentage: number;
  }>;
  unlocated_items: number;
  data_quality: {
    items_without_unit: number;
    items_without_location: number;
    items_without_description: number;
    items_without_state: number;
  };
  recent_activity: Array<{
    id: number;
    inventory_item_id: number;
    operation: string;
    resulting_status: InventoryItemStatus | null;
    occurred_at: string;
  }>;
  attention_units: ProjectDashboardUnit[];
  sectors: DashboardAvailability;
  consolidation: DashboardAvailability;
  productivity: DashboardAvailability;
  filters: {
    period: ProjectDashboardPeriod;
    date_from: string | null;
    date_to: string | null;
    grouping: ProjectDashboardGrouping;
    unit: string | null;
    state: string | null;
    status: InventoryItemStatus | null;
    available_units: string[];
    available_states: string[];
    available_statuses: InventoryItemStatus[];
  };
  limitations: string[];
  timezone: string;
};
/** Situação do acesso ao app (sem dado sensível). */
export type FieldAgentAccessStatus =
  | "NONE"
  | "INVITATION_PENDING"
  | "AWAITING_FIRST_ACCESS"
  | "ACTIVE"
  | "REVOKED";
export type FieldAgentAccess = {
  status: FieldAgentAccessStatus;
  temporary_password_issued_at: string | null;
};
/** Resposta de emissão: temporary_password aparece só aqui, uma vez. */
export type FieldAgentTemporaryPasswordResult = {
  field_agent_id: number;
  linked_user: FieldAgentAccount;
  access: FieldAgentAccess;
  temporary_password_expires_at: string | null;
  temporary_password: string;
};
export type FieldAgent = {
  organization_name?: string;
  linked_user?: FieldAgentAccount | null;
  access?: FieldAgentAccess;
  id: number;
  organization_id: number;
  user_id?: number | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  document?: string | null;
  /** UF (sigla). */
  state?: string | null;
  /** Cidade de residência. */
  city?: string | null;
  /** Quem indicou o inventariante. */
  referral?: string | null;
  status: FieldAgentStatus;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type CreateFieldAgentRequest = {
  user_id?: number | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  document?: string | null;
  state?: string | null;
  city?: string | null;
  referral?: string | null;
  metadata?: Record<string, unknown> | null;
  /** Projetos vinculados já no cadastro (mesma transação). */
  project_ids?: number[];
};

export type UpdateFieldAgentRequest = Partial<Omit<CreateFieldAgentRequest, 'project_ids'>>;
export type FieldAgentSummary = {
  total: number;
  states_count: number;
  without_state: number;
  states: Array<{ state: string; count: number }>;
};
export type FieldAgentFinancialUsage = { id: number; name: string; payments: number; expenses: number };
export type FieldAgentBatchDeleteResult = {
  deleted: number;
  failed: number;
  results: Array<{ id: number; deleted: boolean; message?: string }>;
};
export type FieldAgentDocumentCategory =
  | 'registration_form'
  | 'driver_license'
  | 'medical_exam'
  | 'certificate'
  | 'other';
export type FieldAgentDocument = {
  id: number;
  field_agent_id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  category: FieldAgentDocumentCategory;
  status: 'pending_upload' | 'uploaded' | 'removed';
  uploaded_by_id: number | null;
  created_at: string;
};
export type FieldAgentAccount = { id: number; full_name: string | null; login: string; email: string | null; status: UserStatus };
export type FieldAgentProject = { id: number; project_id: number; project_name: string; role: string | null; status: ProjectFieldAgentStatus; start_date: string | null; end_date: string | null };
export type FieldAgentHistory = { id: number; operation: string; created_at: string; performed_by_name: string; changes: Record<string, { before: unknown; after: unknown }> };

export type ProjectFieldAgentStatus = 'active' | 'inactive' | 'finished';
export type ProjectFieldAgent = {
  id: number;
  organization_id: number;
  project_id: number;
  field_agent_id: number;
  role?: string | null;
  status: ProjectFieldAgentStatus;
  start_date?: string | null;
  end_date?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
};

export type AssignProjectFieldAgentRequest = {
  field_agent_id: number;
  role?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  notes?: string | null;
};

export type UpdateProjectFieldAgentRequest = Omit<Partial<AssignProjectFieldAgentRequest>, 'field_agent_id'> & {
  status?: ProjectFieldAgentStatus;
};

export type InventoryItemStatus = 'pending' | 'evaluated' | 'divergent' | 'not_found' | 'duplicated' | 'removed' | 'inactive';
export type InventoryItem = {
  id: number;
  organization_id: number;
  project_id: number;
  external_item_id?: string | null;
  sequence?: string | null;
  old_plate?: string | null;
  old_plate_2?: string | null;
  /** Só na lista: descrição está no catálogo (nulo se a organização não tem catálogo). */
  in_catalog?: boolean | null;
  new_plate?: string | null;
  unit_text?: string | null;
  address_text?: string | null;
  location_text?: string | null;
  description?: string | null;
  brand?: string | null;
  model?: string | null;
  serial_number?: string | null;
  capacity?: string | null;
  year?: number | null;
  notes?: string | null;
  source?: string | null;
  used_value?: string | null;
  new_value?: string | null;
  status: InventoryItemStatus;
  metadata?: Record<string, unknown> | null;
  created_by_id?: number | null;
  updated_by_id?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type InventoryItemInput = {
  old_plate_2?: string | null;
  /** Na edição: updated_at que a tela tinha ao abrir (409 se mudou). */
  expected_updated_at?: string;
  external_item_id?: string | null;
  sequence?: string | null;
  old_plate?: string | null;
  new_plate?: string | null;
  unit_text?: string | null;
  address_text?: string | null;
  location_text?: string | null;
  description?: string | null;
  brand?: string | null;
  model?: string | null;
  serial_number?: string | null;
  capacity?: string | null;
  year?: number | null;
  notes?: string | null;
  source?: string | null;
  used_value?: string | null;
  new_value?: string | null;
  status?: InventoryItemStatus;
  metadata?: Record<string, unknown> | null;
};

export type InventoryItemImageStatus = 'pending_upload' | 'uploaded' | 'failed' | 'removed';
export type InventoryItemImage = {
  id: number;
  organization_id: number;
  inventory_item_id: number;
  storage_provider: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  checksum?: string | null;
  status: InventoryItemImageStatus;
  uploaded_by_id?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type CreateInventoryItemImageUploadRequest = {
  original_name: string;
  mime_type: 'image/jpeg' | 'image/jpg' | 'image/png' | 'image/webp';
  size_bytes: number;
  checksum?: string | null;
};

export type ConfirmInventoryItemImageUploadRequest = {
  checksum?: string | null;
  size_bytes?: number;
};

export type InventoryItemImageUploadUrlResponse = {
  image: InventoryItemImage;
  upload_url: string;
  expires_in_seconds: number;
};

export type InventoryItemImageDownloadUrlResponse = {
  image: InventoryItemImage;
  download_url: string;
  expires_in_seconds: number;
};

export type InventoryAccountingItemStatus = 'pending' | 'matched' | 'divergent' | 'not_found' | 'ignored' | 'inactive';
export type AccountingImportBatchStatus = 'pending' | 'processing' | 'finished' | 'failed' | 'cancelled';

export type InventoryAccountingItemInput = {
  /** Na edição: updated_at que a tela tinha ao abrir (409 se mudou). */
  expected_updated_at?: string;
  serial_number?: string | null;
  plate?: string | null;
  description?: string | null;
  accounting_account_description?: string | null;
  location?: string | null;
  acquisition_date?: string | null;
  acquisition_value?: string | null;
  /** Valor residual (líquido contábil). */
  residual_value?: string | null;
  base_code?: string | null;
  status?: InventoryAccountingItemStatus;
  investor_code?: string | null;
  note_1?: string | null;
  note_2?: string | null;
  new_inventory_plate?: string | null;
  inventory_description?: string | null;
  inventory_location?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type InventoryAccountingItem = InventoryAccountingItemInput & {
  id: number;
  /** Classificação manual da sobra contábil (NPI, ABRIR NF ou texto livre). */
  surplus_classification?: string | null;
  organization_id: number;
  project_id: number;
  status: InventoryAccountingItemStatus;
  imported_by_id?: number | null;
  import_batch_id?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type AccountingImportBatch = {
  id: number;
  organization_id: number;
  project_id: number;
  original_file_name: string;
  status: AccountingImportBatchStatus;
  total_rows: number;
  processed_rows: number;
  success_rows: number;
  failed_rows: number;
  error_report_path?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type AccountingImportError = {
  row: number;
  errors: string[];
};

export type InventoryPendingIssueType =
  | 'missing_plate'
  | 'plate_gap'
  | 'accounting_item_not_found'
  | 'physical_item_without_accounting_match'
  | 'plate_divergence'
  | 'description_divergence'
  | 'location_divergence'
  | 'duplicated_item'
  | 'manual_issue'
  | 'other';
export type InventoryPendingIssueStatus = 'open' | 'in_review' | 'resolved' | 'ignored' | 'cancelled';
export type InventoryPendingIssueSeverity = 'low' | 'medium' | 'high' | 'critical';

export type InventoryPendingIssueInput = {
  /** Na edição: updated_at que a tela tinha ao abrir (409 se mudou). */
  expected_updated_at?: string;
  inventory_item_id?: number | null;
  accounting_item_id?: number | null;
  type?: InventoryPendingIssueType;
  status?: InventoryPendingIssueStatus;
  severity?: InventoryPendingIssueSeverity;
  title?: string;
  description?: string | null;
  old_value?: Record<string, unknown> | null;
  new_value?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

export type CreateInventoryPendingIssueRequest = Omit<InventoryPendingIssueInput, 'status'> & {
  type: InventoryPendingIssueType;
  title: string;
};

export type ResolveInventoryPendingIssueRequest = {
  resolution_notes?: string | null;
};

export type InventoryPendingIssue = CreateInventoryPendingIssueRequest & {
  id: number;
  organization_id: number;
  project_id: number;
  status: InventoryPendingIssueStatus;
  severity: InventoryPendingIssueSeverity;
  resolution_notes?: string | null;
  resolved_by_id?: number | null;
  /** Só no detalhe: nome de quem resolveu (nulo: usuário removido). */
  resolved_by_name?: string | null;
  resolved_at?: string | null;
  ignored_by_id?: number | null;
  /** Só no detalhe: nome de quem ignorou (nulo: usuário removido). */
  ignored_by_name?: string | null;
  ignored_at?: string | null;
  created_by_id?: number | null;
  updated_by_id?: number | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type GenerateInventoryPendingIssuesResponse = {
  created: number;
  skipped: number;
};

export type PaymentStatus = 'pending' | 'approved' | 'paid' | 'cancelled';
export type ExpenseStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'cancelled';
export type ExpenseAttachmentStatus = 'pending_upload' | 'uploaded' | 'failed' | 'removed';

export type PaymentInput = {
  field_agent_id: number;
  state?: string | null;
  start_date: string;
  end_date: string;
  payment_date?: string | null;
  daily_rate: string;
  additional_amount?: string;
  discount_amount?: string;
  notes?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type FieldAgentPayment = PaymentInput & {
  id: number;
  organization_id: number;
  project_id: number;
  days: number;
  additional_amount: string;
  daily_total: string;
  discount_amount: string;
  final_amount: string;
  status: PaymentStatus;
  created_at: string;
  updated_at: string;
};

export type PaymentSummary = {
  total_pending: string;
  total_approved: string;
  total_paid: string;
  total_cancelled: string;
  total_count: number;
};

export type MarkAsPaidRequest = {
  payment_date?: string | null;
};

export type ExpenseInput = {
  field_agent_id?: number | null;
  description: string;
  reason?: string | null;
  expense_date: string;
  amount: string;
  metadata?: Record<string, unknown> | null;
};

export type Expense = ExpenseInput & {
  id: number;
  /** Código da despesa no projeto. */
  project_sequence?: number | null;
  organization_id: number;
  project_id: number;
  status: ExpenseStatus;
  created_at: string;
  updated_at: string;
};

export type RejectExpenseRequest = {
  reason: string;
};

export type ExpenseAttachment = {
  id: number;
  organization_id: number;
  expense_id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  checksum?: string | null;
  status: ExpenseAttachmentStatus;
  created_at: string;
};

export type CreateExpenseAttachmentUploadRequest = {
  original_name: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  size_bytes: number;
  checksum?: string | null;
};

export type ConfirmExpenseAttachmentUploadRequest = {
  checksum?: string | null;
  size_bytes?: number;
};

export type ExpenseAttachmentUploadUrlResponse = {
  attachment: ExpenseAttachment;
  upload_url: string;
  expires_in_seconds: number;
};

export type ExpenseAttachmentDownloadUrlResponse = {
  attachment: ExpenseAttachment;
  download_url: string;
  expires_in_seconds: number;
};

export type ImportSessionType = 'mobile_sync' | 'inventory_items_import' | 'accounting_items_import' | 'images_import' | 'raw_backup_import' | 'incremental_sync' | 'physical_observations_import';
export type ImportSessionSource = 'mobile_app' | 'web_admin' | 'api_client' | 'system' | 'migration';
export type ImportSessionStatus = 'open' | 'receiving' | 'processing' | 'finished' | 'finished_with_errors' | 'failed' | 'cancelled' | 'expired';
export type ImportPayloadStatus = 'received' | 'processing' | 'processed' | 'partially_processed' | 'failed' | 'duplicated' | 'ignored';
export type ImportFileType = 'raw_payload' | 'raw_backup' | 'image' | 'other';
export type ImportFileStatus = 'pending_upload' | 'uploaded' | 'processed' | 'failed' | 'removed';

export type ImportSessionInput = {
  type: ImportSessionType;
  source: ImportSessionSource;
  expected_payloads?: number;
  metadata?: Record<string, unknown>;
};

export type ImportSession = {
  id: number;
  organization_id: number;
  project_id: number;
  type: ImportSessionType;
  source: ImportSessionSource;
  status: ImportSessionStatus;
  session_uuid: string;
  expected_payloads?: number | null;
  received_payloads: number;
  processed_payloads: number;
  failed_payloads: number;
  total_items: number;
  total_images: number;
  total_created: number;
  total_updated: number;
  total_deleted: number;
  total_failed: number;
  raw_backup_path?: string | null;
  error_message?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type ImportPayloadInput = {
  payload_number: number;
  idempotency_key: string;
  checksum?: string | null;
  items: Array<Record<string, unknown>>;
  metadata?: Record<string, unknown>;
};

export type ImportPayload = {
  id: number;
  payload_number: number;
  idempotency_key: string;
  checksum?: string | null;
  status: ImportPayloadStatus;
  items_count: number;
  images_count: number;
  created_count: number;
  updated_count: number;
  deleted_count: number;
  failed_count: number;
  raw_payload_path?: string | null;
  error_message?: string | null;
};

export type ImportPayloadError = {
  id: number;
  row_number?: number | null;
  item_reference?: string | null;
  error_code: string;
  error_message: string;
  created_at: string;
};

export type ImportFile = {
  id: number;
  type: ImportFileType;
  storage_provider?: string;
  bucket?: string;
  path?: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  checksum?: string | null;
  status: ImportFileStatus;
};

export type CreateImportFileUploadRequest = {
  type: ImportFileType;
  original_name: string;
  mime_type: string;
  size_bytes: number;
};

export type ConfirmImportFileUploadRequest = {
  checksum?: string | null;
  size_bytes?: number;
};

export type ImportFileUploadUrlResponse = {
  file: ImportFile;
  upload_url: string;
  expires_in_seconds: number;
};

export type ImportFileDownloadUrlResponse = {
  file: ImportFile;
  download_url: string;
  expires_in_seconds: number;
};

export type InventorySessionStatus = 'draft' | 'active' | 'finished' | 'cancelled';
export type InventoryRoundKind = 'initial' | 'reinventory';
export type InventoryRoundStatus = 'active' | 'finished' | 'cancelled';
export type InventoryObservationResult = 'found' | 'not_found' | 'divergent' | 'duplicated';
export type InventoryEvidenceStatus = 'pending_upload' | 'uploaded';
export type InventoryEvidenceMimeType = 'image/jpeg' | 'image/jpg' | 'image/png' | 'image/webp';
export type InventoryDomainConflictCode =
  | 'INVENTORY_SESSION_STATUS_INVALID'
  | 'INVENTORY_SESSION_HAS_ACTIVE_ROUNDS'
  | 'INVENTORY_SESSION_NOT_ACTIVE'
  | 'INVENTORY_ROUND_NOT_ACTIVE'
  | 'INVENTORY_ROUND_CONCURRENT_MODIFICATION'
  | 'REINVENTORY_REQUIRES_PRIOR_OBSERVATION'
  | 'REINVENTORY_ITEM_MISMATCH'
  | 'FIELD_AGENT_NOT_ASSIGNED'
  | 'OBSERVATION_ALREADY_RECORDED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'INVENTORY_OBSERVATION_CONFLICT'
  | 'OBSERVATION_EVIDENCE_NOT_UPLOADED'
  | 'RECONCILIATION_REQUIRES_OBSERVATIONS'
  | 'RECONCILIATION_ALREADY_CONSOLIDATED'
  | 'PROJECT_STATUS_BLOCKS_OPERATION';
export type ReconciliationStatus = 'matched' | 'physical_surplus' | 'accounting_surplus' | 'duplicate' | 'plate_divergence';
export type ConsolidationDecision = 'accepted' | 'corrected' | 'rejected';

export type InventorySession = {
  id: number;
  organization_id: number;
  project_id: number;
  name: string;
  status: InventorySessionStatus;
  current_round_id?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  created_by_id: number | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type InventorySessionDetail = InventorySession & {
  current_round_id: number | null;
};

export type InventoryRound = {
  id: number;
  session_id: number;
  round_number: number;
  kind: InventoryRoundKind;
  type: InventoryRoundKind;
  inventory_item_id: number | null;
  reason: string | null;
  status: InventoryRoundStatus;
  requested_by_id: number | null;
  /** Nome do solicitante (só na listagem de rodadas; nulo: usuário removido). */
  requested_by_name?: string | null;
  created_by_id: number | null;
  started_at: string;
  finished_at: string | null;
  created_at: string;
};

export type InventorySessionStartResponse = {
  session: InventorySession;
  round: InventoryRound;
};

export type InventoryObservation = {
  id: number;
  session_id: number;
  round_id: number;
  inventory_item_id: number;
  field_agent_id: number;
  /** Nome do inventariante (só na listagem; nulo: inventariante removido). */
  field_agent_name?: string | null;
  prior_observation_id?: number | null;
  idempotency_key?: string | null;
  result: InventoryObservationResult;
  observed_plate?: string | null;
  observed_serial_number?: string | null;
  unit_text?: string | null;
  sector_text?: string | null;
  location_text?: string | null;
  notes?: string | null;
  captured_at: string;
  received_at: string;
};

export type CreateInventoryObservationRequest = {
  inventory_item_id: number;
  field_agent_id: number;
  idempotency_key?: string;
  result: InventoryObservationResult;
  observed_plate?: string | null;
  observed_serial_number?: string | null;
  unit_text?: string | null;
  sector_text?: string | null;
  location_text?: string | null;
  notes?: string | null;
  captured_at?: string;
};

export type InventoryEvidence = {
  id: number;
  organization_id: number;
  project_id: number;
  session_id: number;
  round_id: number;
  observation_id: number;
  storage_provider: string;
  bucket: string;
  storage_key: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  checksum: string | null;
  status: InventoryEvidenceStatus;
  created_by_id: number | null;
  /** Nome de quem enviou (só na listagem; nulo: usuário removido). */
  created_by_name?: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateInventoryEvidenceUploadRequest = {
  original_name: string;
  mime_type: InventoryEvidenceMimeType;
  size_bytes: number;
  checksum?: string | null;
};

export type ConfirmInventoryEvidenceUploadRequest = {
  checksum?: string | null;
  size_bytes?: number | null;
};

export type InventoryEvidenceUploadUrlResponse = {
  evidence: InventoryEvidence;
  upload_url: string;
  expires_in_seconds: number;
};

export type InventoryEvidenceDownloadUrlResponse = {
  evidence: InventoryEvidence;
  download_url: string;
  expires_in_seconds: number;
};

export type InventoryReconciliation = {
  id: number;
  session_id: number;
  run_number: number;
  inventory_item_id?: number | null;
  observation_id?: number | null;
  accounting_item_id?: number | null;
  status: ReconciliationStatus;
  physical_plate?: string | null;
  accounting_plate?: string | null;
  evidence?: Record<string, unknown> | null;
  created_by_id: number | null;
  created_at: string;
};

export type InventoryReconciliationRun = {
  run_number: number;
  records: InventoryReconciliation[];
};

export type AssetValuation = {
  batch_operation_id?: number|null;
  id: number;
  inventory_item_id: number;
  source: string;
  new_value?: string | null;
  used_value?: string | null;
  valuation_date: string;
  notes?: string | null;
  responsible_by_id: number;
  /** Nome do responsável (só na listagem; nulo: usuário removido). */
  responsible_by_name?: string | null;
  created_at: string;
};

export type PlateHistoryEntry = {
  id: number;
  inventory_item_id: number;
  source: 'field' | 'physical_base' | 'accounting_base' | 'manual';
  observation_id?: number | null;
  session_id?: number | null;
  round_id?: number | null;
  round_number?: number | null;
  captured_at?: string | null;
  field_agent_id?: number | null;
  /** Nome do inventariante (nulo: inventariante removido). */
  field_agent_name?: string | null;
  previous_plate?: string | null;
  observed_plate?: string | null;
  recorded_by_id?: number | null;
  /** Nome de quem registrou (nulo: usuário removido). */
  recorded_by_name?: string | null;
  created_at: string;
};

export type ExpenseAccountabilityStatus = 'open' | 'closed' | 'cancelled';
export type ExpenseAccountability = {
  id: number;
  organization_id: number;
  project_id: number;
  field_agent_id: number;
  period_start: string;
  period_end: string;
  status: ExpenseAccountabilityStatus;
  total_amount: string;
  notes?: string | null;
  responsible_by_id: number;
  closed_by_id?: number | null;
  closed_at?: string | null;
  expense_ids: number[];
  /** Nome do inventariante (nulo = removido). */
  field_agent_name?: string | null;
  /** Código e descrição das despesas vinculadas (mesma ordem de expense_ids). */
  expenses?: Array<{ id: number; project_sequence: number | null; description: string | null; amount: string | null }>;
  created_at: string;
  updated_at: string;
};

export type ExpenseInstallment = {
  id: number;
  expense_id: number;
  installment_number: number;
  installment_count: number;
  due_date: string;
  amount: string;
  origin?: string | null;
  created_at: string;
};

/** Item citado no relatório de placas (Pendências de placa). */
export type PlateReportItem = {
  id: number;
  external_item_id: string | null;
  new_plate: string | null;
  old_plate: string | null;
  old_plate_2: string | null;
  unit_text: string | null;
  location_text: string | null;
  description: string | null;
  technician: { user_id: number; name: string | null; field_agent_id: number | null } | null;
  created_at: string | null;
};

export type PlateReport = {
  project_id: number;
  generated_at: string;
  totals: { items: number; with_new_plate: number; numeric_new_plates: number; non_numeric_new_plates: number };
  missing_new_plates: { from: number | null; to: number | null; count: number; ranges: string[] };
  duplicated_new_plates: { plate: string; items: PlateReportItem[] }[];
  duplicated_old_plates: { plate: string; items: PlateReportItem[] }[];
  last_new_plate_by_technician: PlateReportItem[];
};

/** Linha do histórico de alterações (auditoria) do item. */
export type InventoryItemHistoryEntry = {
  id: number;
  operation: string;
  changes: Record<string, { before: unknown; after: unknown }> | null;
  performed_by_id: number | null;
  performed_by_name: string | null;
  created_at: string;
};

/** Bem do catálogo da organização (descrição padronizada). */
export type CatalogAsset = {
  id: number;
  organization_id: number;
  description: string;
  description_normalized: string;
  category: string | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
};

/** Campos que a edição em massa pode alterar (lista fechada). */
export type BulkUpdateField = 'unit_text' | 'address_text' | 'location_text' | 'description' | 'brand' | 'model' | 'capacity' | 'source' | 'notes' | 'status';

export type BulkUpdateRequest = {
  selection: { kind: 'filters'; filters: Record<string, string | number | undefined>; exclude_ids?: number[] } | { kind: 'ids'; ids: number[] };
  field: BulkUpdateField;
  value: string | null;
  preview: boolean;
  expected_count?: number;
};
