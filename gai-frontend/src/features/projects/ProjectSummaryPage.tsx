import {
  AlertTriangle,
  CircleDollarSign,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Image,
  ListChecks,
  Plus,
  UserPlus,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { companiesApi, organizationsApi } from '@/api/endpoints';
import { ApiError } from '@/api/http';
import { MetricCard, ProgressCard } from '@/components/base/Cards';
import { EmptyState, ErrorState, LoadingState } from '@/components/base/States';
import { PageContainer } from '@/components/base/PageContainer';
import { PageHeader } from '@/components/base/PageHeader';
import { StatusBadge } from '@/components/base/StatusBadge';
import { PermissionGate } from '@/features/auth/PermissionGate';
import { usePermissions } from '@/features/auth/usePermissions';
import { ProjectFieldAgentsPanel } from '@/features/field-agents/ProjectFieldAgentsPanel';
import { cn } from '@/utils/cn';
import { formatDateTime, formatMoney } from '@/utils/format';
import type { Project, ProjectStatus, ProjectSummary } from '@/types/api';
import { ProjectLifecycleActions } from './ProjectLifecycleActions';
import { formatProjectDate } from './projectFields';
import { ProjectRegistrationDetails } from './ProjectRegistrationDetails';
import { ProjectUnitsPanel } from './ProjectUnitsPanel';
import { canMutateProjectOperations } from './projectLifecycle';
import { projectTabAlerts } from './projectNavigation';
import { useProject, useProjectDashboard } from './projectQueries';

const projectStatusLabels: Record<ProjectStatus, string> = {
  draft: 'Rascunho',
  active: 'Ativo',
  paused: 'Pausado',
  inactive: 'Inativo',
  finished: 'Finalizado',
  cancelled: 'Cancelado',
  archived: 'Arquivado',
};

const lockedStatuses: ProjectStatus[] = ['finished', 'cancelled', 'archived', 'inactive'];

type Alert = {
  title: string;
  description: string;
  tone?: 'warning' | 'danger' | 'info';
};

export function ProjectSummaryPage() {
  const projectId = Number(useParams().projectId);
  const enabled = Number.isFinite(projectId);
  const project = useProject(enabled ? projectId : undefined);
  const dashboard = useProjectDashboard(enabled ? projectId : undefined);
  const projectData = project.data;
  const data = dashboard.data;
  const title = projectData?.name ?? data?.project.name ?? 'Workspace do projeto';
  const { hash } = useLocation();
  useEffect(() => {
    if (projectData && data && ['#unidades', '#inventariantes', '#configuracoes'].includes(hash)) {
      document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' });
    }
  }, [hash, projectData, data]);

  return (
    <PageContainer>
      <PageHeader
        title={title}
        description="Workspace operacional do projeto, com indicadores consolidados e atalhos para os módulos de campo."
        action={projectData ? <ProjectActions project={projectData} /> : null}
      />
      {project.isLoading || dashboard.isLoading ? <LoadingState label="Carregando workspace do projeto" /> : null}
      {project.isError ? <ProjectError error={project.error} onRetry={() => project.refetch()} /> : null}
      {!project.isError && dashboard.isError ? <ProjectError error={dashboard.error} onRetry={() => dashboard.refetch()} /> : null}
      {!project.isLoading && !dashboard.isLoading && !project.isError && !dashboard.isError && !projectData && !data ? (
        <EmptyState title="Projeto não encontrado" description="O projeto solicitado não existe ou não está disponível para este usuário." />
      ) : null}
      {projectData ? <ProjectRegistrationDetails project={projectData} /> : null}
      {projectData && data ? <ProjectWorkspace project={projectData} summary={data} /> : null}
    </PageContainer>
  );
}

function ProjectWorkspace({ project, summary }: { project: Project; summary: ProjectSummary }) {
  const alerts = buildAlerts(project, summary);
  return (
    <div className="grid gap-6">
      <ProjectHero project={project} summary={summary} />
      <MetricGrid summary={summary} />
      <ProjectProgress project={project} summary={summary} />
      <OperationalAlerts alerts={alerts} />
      <QuickActions project={project} />
      <ModuleSummary projectId={project.id} summary={summary} />
      <RecentActivity activity={summary.recent_activity} />
      <PermissionGate permissions={['project-units:read']}>
        <ProjectUnitsPanel project={project} />
      </PermissionGate>
      <PermissionGate permissions={['project-field-agents:read']}>
        <ProjectFieldAgentsPanel project={project} />
      </PermissionGate>
      <ProjectSettings project={project} />
    </div>
  );
}

function ProjectHero({ project, summary }: { project: Project; summary: ProjectSummary }) {
  return (
    <section className="premium-panel relative grid gap-6 overflow-hidden p-5 sm:p-7 lg:grid-cols-[1.2fr_0.8fr]">
      <div className="relative z-10 grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge value={project.status} />
          <span className="text-xs font-semibold text-muted-foreground">Status: {projectStatusLabels[project.status] ?? project.status}</span>
        </div>
        <p className="max-w-3xl text-sm leading-7 text-muted-foreground">
          {project.description || 'Projeto sem descrição cadastrada.'}
        </p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <ProjectContextInfo project={project} />
          <Info label="Início" value={formatProjectDate(project.start_date)} />
          <Info label="Término" value={formatProjectDate(project.end_date)} />
          <Info label="Criado em" value={formatDateTime(project.created_at)} />
          <Info label="Atualizado em" value={formatDateTime(project.updated_at)} />
          <Info label="Avaliados" value={`${summary.inventory.evaluated_items}/${summary.inventory.total_items}`} />
          <Info label="Inventariantes ativos" value={summary.field_agents.active_field_agents} />
        </dl>
      </div>
      <div className="relative z-10 grid content-start gap-4 rounded-2xl border border-primary/15 bg-gradient-to-br from-primary-subtle via-card/80 to-accent/55 p-5 shadow-inner-highlight dark:from-primary/10 dark:via-card/75 dark:to-accent/30">
        <div>
          <p className="eyebrow">Pulso do projeto</p>
          <p className="mt-1.5 text-sm font-bold">Saude operacional</p>
        </div>
        <ProgressCard label="Inventário avaliado" value={Number(summary.inventory.progress_percentage ?? 0)} />
        <p className="text-sm leading-6 text-muted-foreground">
          {summary.inventory.pending_items} itens pendentes, {summary.pending_issues.open_pending_issues} pendências abertas e {summary.images.total_images} imagens registradas.
        </p>
      </div>
    </section>
  );
}

function ProjectActions({ project }: { project: Project }) {
  const location = useLocation();
  return (
    <div className="flex flex-wrap gap-2">
      {canMutateProjectOperations(project.status) ? (
        <PermissionGate permissions={['projects:update']}>
          <LinkButton to={`/app/projects?edit=${project.id}&return_to=${encodeURIComponent(location.pathname + location.search + location.hash)}`} label="Editar projeto" />
        </PermissionGate>
      ) : null}
      <ProjectLifecycleActions project={project} />
    </div>
  );
}

function MetricGrid({ summary }: { summary: ProjectSummary }) {
  const financial = summary.financial;
  const imports = summary.imports;
  const exports = summary.exports;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Total de itens" value={summary.inventory.total_items} hint={`${summary.inventory.evaluated_items} avaliados`} icon={<ListChecks size={18} />} />
      <MetricCard label="Itens pendentes" value={summary.inventory.pending_items} hint={`${summary.inventory.divergent_items} divergentes`} />
      <MetricCard label="Imagens" value={summary.images.total_images} hint={`${summary.images.pending_upload_images} pendentes de upload`} icon={<Image size={18} />} />
      <MetricCard label="Base contábil" value={summary.accounting.total_accounting_items} hint={`${summary.accounting.matched_accounting_items} conciliados`} icon={<FileSpreadsheet size={18} />} />
      <MetricCard label="Pendências abertas" value={summary.pending_issues.open_pending_issues} hint={`${summary.pending_issues.critical_pending_issues} críticas`} icon={<AlertTriangle size={18} />} />
      <MetricCard label="Financeiro total" value={financial ? formatMoney(financial.financial_total_amount) : 'Pendente'} hint={financial ? `${financial.pending_payments} pagamentos pendentes` : 'Indicador ainda indisponível.'} icon={<CircleDollarSign size={18} />} />
      <MetricCard label="Importações em processamento" value={imports?.processing_import_sessions ?? 'Pendente'} hint={imports ? `${imports.failed_import_sessions} com falha` : 'Indicador ainda indisponível.'} icon={<FileUp size={18} />} />
      <MetricCard label="Exportações concluídas" value={exports?.finished_export_jobs ?? 0} hint={exports ? `${exports.failed_export_jobs} com falha` : 'Nenhum job registrado.'} icon={<FileDown size={18} />} />
    </div>
  );
}

function ProjectProgress({ project, summary }: { project: Project; summary: ProjectSummary }) {
  const locked = lockedStatuses.includes(project.status);
  return (
    <section className="premium-panel grid gap-6 p-5 sm:p-6 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <p className="eyebrow">Performance</p>
        <h2 className="mt-2 text-lg font-bold tracking-tight">Progresso do projeto</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Percentual calculado a partir dos itens avaliados sobre o total operacional.
        </p>
      </div>
      <div className="grid gap-3">
        <ProgressCard label="Itens avaliados" value={Number(summary.inventory.progress_percentage ?? 0)} />
        <p className="rounded-xl border border-border/60 bg-muted/35 p-3 text-sm leading-6 text-muted-foreground">
          Status operacional: <span className="font-medium text-foreground">{projectStatusLabels[project.status] ?? project.status}</span>.
          {locked ? ' Ações operacionais devem ser revisadas antes de continuar.' : ' Projeto apto para operação conforme permissões do usuário.'}
        </p>
      </div>
    </section>
  );
}

function OperationalAlerts({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) {
    return (
      <section className="premium-panel p-5 sm:p-6">
        <p className="eyebrow">Monitoramento</p>
        <h2 className="mt-2 text-lg font-bold tracking-tight">Alertas operacionais</h2>
        <p className="mt-2 text-sm text-muted-foreground">Nenhum alerta operacional disponível com as métricas atuais.</p>
      </section>
    );
  }
  return (
    <section className="grid gap-4">
      <div>
        <p className="eyebrow">Monitoramento</p>
        <h2 className="mt-2 text-lg font-bold tracking-tight">Alertas operacionais</h2>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {alerts.map((alert) => (
          <div key={alert.title} className={cn('relative overflow-hidden rounded-xl border bg-card/80 p-4 shadow-panel', alert.tone === 'danger' ? 'border-destructive/30 bg-destructive/[0.035]' : alert.tone === 'warning' ? 'border-warning/30 bg-warning-subtle/40' : 'border-info/25 bg-info-subtle/35')}>
            <span className={cn('absolute inset-y-0 left-0 w-1', alert.tone === 'danger' ? 'bg-destructive' : alert.tone === 'warning' ? 'bg-warning' : 'bg-info')} aria-hidden="true" />
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className={cn(alert.tone === 'danger' ? 'text-destructive' : alert.tone === 'warning' ? 'text-warning' : 'text-info')} size={16} /> {alert.title}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{alert.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function QuickActions({ project }: { project: Project }) {
  const navigate = useNavigate();
  const locked = lockedStatuses.includes(project.status);
  const actions = [
    { label: 'Novo item', to: `/app/projects/${project.id}/inventory-items?new=1`, permissions: ['inventory-items:create'], icon: <Plus size={18} /> },
    { label: 'Nova sessão de inventário', to: `/app/projects/${project.id}/inventory/sessions`, permissions: ['inventory-sessions:create'], icon: <Plus size={18} /> },
    { label: 'Importar base contábil', to: `/app/projects/${project.id}/accounting-items?import=1`, permissions: ['inventory-accounting-items:import'], icon: <FileSpreadsheet size={18} /> },
    { label: 'Gerar pendências', to: `/app/projects/${project.id}/pending-issues?generate=1`, permissions: ['inventory-pending-issues:generate'], icon: <AlertTriangle size={18} /> },
    { label: 'Nova despesa', to: `/app/projects/${project.id}/finance?tab=expenses&new=1`, permissions: ['expenses:create'], icon: <CircleDollarSign size={18} /> },
    { label: 'Novo pagamento', to: `/app/projects/${project.id}/finance?tab=payments&new=1`, permissions: ['payments:create'], icon: <CircleDollarSign size={18} /> },
    { label: 'Nova exportação', to: `/app/projects/${project.id}/export-jobs?new=1`, permissions: ['export-jobs:create'], icon: <FileDown size={18} /> },
    { label: 'Nova importação', to: `/app/projects/${project.id}/import-sessions?new=1`, permissions: ['import-sessions:create'], icon: <FileUp size={18} /> },
    { label: 'Vincular inventariante', to: '#inventariantes', permissions: ['project-field-agents:assign'], icon: <UserPlus size={18} /> },
  ];
  return (
    <section className="grid gap-4">
      <div>
        <p className="eyebrow">Produtividade</p>
        <h2 className="mt-2 text-lg font-bold tracking-tight">Ações rápidas</h2>
        <p className="mt-1 text-sm text-muted-foreground">{locked ? 'Projeto bloqueado operacionalmente; atalhos ficam sinalizados.' : 'Atalhos respeitam permissões e levam aos fluxos existentes.'}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((action) => (
          <PermissionGate key={action.label} permissions={action.permissions}>
            <button type="button" className="group flex min-h-24 items-center gap-3 rounded-xl border border-border/70 bg-card/80 p-4 text-left shadow-panel transition duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:bg-primary-subtle hover:shadow-elevated disabled:cursor-not-allowed disabled:opacity-50" disabled={locked && action.label !== 'Nova exportação'} onClick={() => navigate(action.to)}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition group-hover:scale-105">{action.icon}</span>
              <span>
                <span className="block text-sm font-semibold">{action.label}</span>
                <span className="mt-1 block text-xs text-muted-foreground">Abrir módulo</span>
              </span>
            </button>
          </PermissionGate>
        ))}
      </div>
    </section>
  );
}

function ModuleSummary({ projectId, summary }: { projectId: number; summary: ProjectSummary }) {
  // Remuneração e Despesas saíram da barra do Painel Geral: o alerta ⚠ delas (só para quem
  // aprova ou reprograma) passa a aparecer no cartão do módulo, com a mesma regra da barra.
  const { hasPermission } = usePermissions();
  const alerts = projectTabAlerts(summary, {
    approvePayments: hasPermission('payments:approve'),
    approveExpenses: hasPermission('expenses:approve'),
    reschedulePayments: hasPermission('payments:reschedule'),
  });
  const modules: Array<{ title: string; description: string; to: string; permissions: string[]; alert?: string }> = [
    { title: 'Itens inventariados', description: `${summary.inventory.pending_items} pendentes, ${summary.inventory.divergent_items} divergentes e ${summary.inventory.not_found_items} não encontrados.`, to: `/app/projects/${projectId}/inventory-items`, permissions: ['inventory-items:read'] },
    { title: 'Inventário operacional', description: 'Sessões, rodadas, observações, reinventários e conciliações versionadas.', to: `/app/projects/${projectId}/inventory/sessions`, permissions: ['inventory-sessions:read'] },
    { title: 'Base contábil', description: `${summary.accounting.total_accounting_items} itens, ${summary.accounting.matched_accounting_items} conciliados e ${summary.accounting.divergent_accounting_items} divergentes.`, to: `/app/projects/${projectId}/accounting-items`, permissions: ['inventory-accounting-items:read'] },
    { title: 'Pendências', description: `${summary.pending_issues.open_pending_issues} abertas, ${summary.pending_issues.resolved_pending_issues} resolvidas e ${summary.pending_issues.critical_pending_issues} críticas.`, to: `/app/projects/${projectId}/pending-issues`, permissions: ['inventory-pending-issues:read'] },
    { title: 'Contratos', description: 'Contratos do projeto, aditivos e indicadores comerciais.', to: `/app/projects/${projectId}/contracts`, permissions: ['contracts:read'] },
    { title: 'Remuneração', description: 'Diárias dos inventariantes no projeto, aprovação e pagamento.', to: `/app/projects/${projectId}/finance/remuneration`, permissions: ['payments:read'], alert: alerts.remuneration?.description },
    { title: 'Financeiro', description: summary.financial ? `${formatMoney(summary.financial.financial_total_amount)} em pagamentos e despesas.` : 'Resumo financeiro não retornado pelo dashboard.', to: `/app/projects/${projectId}/finance`, permissions: ['payments:read', 'expenses:read'], alert: alerts.finance?.description },
    { title: 'Prestação de contas', description: 'Despesas elegíveis, fechamento e parcelas com total calculado pelo sistema.', to: `/app/projects/${projectId}/finance/accountabilities`, permissions: ['expense-accountabilities:read'] },
    { title: 'Importações', description: summary.imports ? `${summary.imports.total_import_sessions} sessões, ${summary.imports.processing_import_sessions} em processamento e ${summary.imports.failed_import_sessions} com falha.` : 'Resumo de importações não retornado pelo dashboard.', to: `/app/projects/${projectId}/import-sessions`, permissions: ['import-sessions:read'] },
    { title: 'Exportações', description: summary.exports ? `${summary.exports.total_export_jobs} jobs, ${summary.exports.finished_export_jobs} concluídos e ${summary.exports.failed_export_jobs} com falha.` : 'Nenhuma exportação registrada.', to: `/app/projects/${projectId}/export-jobs`, permissions: ['export-jobs:read'] },
  ];
  return (
    <section className="grid gap-4">
      <div>
        <p className="eyebrow">Módulos conectados</p>
        <h2 className="mt-2 text-lg font-bold tracking-tight">Resumo por módulo</h2>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {modules.map((module) => (
          <PermissionGate key={module.title} permissions={module.permissions}>
            <Link className="interactive-card premium-panel group p-5" to={module.to}>
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-semibold">{module.title}</h3>
                <span className="grid size-7 place-items-center rounded-lg bg-muted text-muted-foreground transition group-hover:bg-primary group-hover:text-primary-foreground">→</span>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{module.description}</p>
              {module.alert ? (
                <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-destructive">
                  <AlertTriangle size={14} aria-hidden="true" /> Atenção: {module.alert}
                </p>
              ) : null}
            </Link>
          </PermissionGate>
        ))}
      </div>
    </section>
  );
}

function RecentActivity({ activity }: { activity?: ProjectSummary['recent_activity'] }) {
  const rows = [
    { label: 'Último item criado', value: activity?.last_inventory_item_created_at },
    { label: 'Último item atualizado', value: activity?.last_inventory_item_updated_at },
    { label: 'Última importação finalizada', value: activity?.last_import_finished_at },
    { label: 'Última exportação finalizada', value: activity?.last_export_finished_at },
    { label: 'Última pendência criada', value: activity?.last_pending_issue_created_at },
    { label: 'Último pagamento atualizado', value: activity?.last_payment_updated_at },
  ];
  const hasAny = rows.some((row) => row.value);
  return (
    <section className="premium-panel p-5 sm:p-6">
      <p className="eyebrow">Timeline</p>
      <h2 className="mt-2 text-lg font-bold tracking-tight">Atividades recentes</h2>
      {!activity || !hasAny ? (
        <p className="mt-2 text-sm text-muted-foreground">O histórico detalhado de atividades ainda não está disponível. Por enquanto, aparecem apenas alguns marcos do projeto.</p>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => <Info key={row.label} label={row.label} value={formatDateTime(row.value)} />)}
        </dl>
      )}
    </section>
  );
}

function ProjectSettings({ project }: { project: Project }) {
  const settings = project.settings && Object.keys(project.settings).length ? project.settings : null;
  return (
    <section id="configuracoes" className="premium-panel scroll-mt-52 p-5 sm:p-6">
      <p className="eyebrow">Configurações</p>
      <h2 className="mt-2 text-lg font-bold tracking-tight">Configurações operacionais</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Nenhuma configuração operacional suportada pode ser alterada nesta versão.</p>
      {settings ? (
        <details className="mt-4 rounded-xl border border-border/60 bg-muted/25 p-4">
          <summary className="cursor-pointer text-sm font-semibold">Dados legados somente para consulta</summary>
          <pre className="mt-3 overflow-x-auto whitespace-pre-wrap text-xs text-muted-foreground">{JSON.stringify(settings, null, 2)}</pre>
        </details>
      ) : null}
    </section>
  );
}

function buildAlerts(project: Project, summary: ProjectSummary): Alert[] {
  const alerts: Alert[] = [];
  if (summary.pending_issues.critical_pending_issues > 0) {
    alerts.push({ title: 'Pendências críticas', description: `${summary.pending_issues.critical_pending_issues} pendência(s) crítica(s) exigem revisão.`, tone: 'danger' });
  }
  if ((summary.imports?.failed_import_sessions ?? 0) > 0) {
    alerts.push({ title: 'Importações com falha', description: `${summary.imports?.failed_import_sessions ?? 0} sessão(ões) de importação falharam.`, tone: 'warning' });
  }
  if ((summary.exports?.failed_export_jobs ?? 0) > 0) {
    alerts.push({ title: 'Exportações com falha', description: `${summary.exports?.failed_export_jobs ?? 0} exportação(ões) falharam.`, tone: 'warning' });
  }
  if ((summary.financial?.pending_payments ?? 0) > 0) {
    alerts.push({ title: 'Pagamentos pendentes', description: `${summary.financial?.pending_payments ?? 0} pagamento(s) pendente(s) no financeiro.`, tone: 'info' });
  }
  if (summary.field_agents.total_field_agents === 0) {
    alerts.push({ title: 'Projeto sem inventariantes', description: 'Vincule inventariantes antes de iniciar a execução em campo.', tone: 'warning' });
  }
  if (summary.inventory.total_items === 0) {
    alerts.push({ title: 'Projeto sem itens', description: 'Nenhum item inventariado foi registrado para este projeto.', tone: 'warning' });
  }
  if (summary.accounting.total_accounting_items === 0) {
    alerts.push({ title: 'Base contábil não importada', description: 'A base contábil ainda não possui itens para conciliação.', tone: 'info' });
  }
  if (lockedStatuses.includes(project.status)) {
    alerts.push({ title: 'Projeto bloqueado operacionalmente', description: `Status atual: ${projectStatusLabels[project.status] ?? project.status}.`, tone: 'warning' });
  }
  return alerts;
}

function ProjectError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof Error ? error.message : 'Não foi possível carregar o workspace do projeto.';
  // Decide pelo status/código da API, não pelo texto (que é traduzido).
  if (error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND')) {
    return <EmptyState title="Projeto não encontrado" description="Este projeto não existe ou foi removido." />;
  }
  return <ErrorState message={message} onRetry={onRetry} />;
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/55 bg-muted/25 p-3">
      <dt className="text-[0.625rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</dt>
      <dd className="mt-1.5 font-semibold text-foreground">{value}</dd>
    </div>
  );
}

function ProjectContextInfo({ project }: { project: Project }) {
  const { hasPermission } = usePermissions();
  const canReadCompany = hasPermission('companies:read');
  const canReadOrganization = hasPermission('organizations:read');
  const company = useQuery({
    queryKey: ['companies', 'project-context', project.company_id],
    queryFn: () => companiesApi.get(project.company_id!),
    enabled: canReadCompany && Boolean(project.company_id),
  });
  const organization = useQuery({
    queryKey: ['organizations', 'project-context', project.organization_id],
    queryFn: () => organizationsApi.get(project.organization_id),
    enabled: canReadOrganization,
  });
  return (
    <>
      <Info label="Empresa vinculada" value={project.company_id ? company.data?.name ?? 'Empresa vinculada' : 'Não vinculada'} />
      <Info label="Organização" value={organization.data?.trade_name || organization.data?.legal_name || (canReadOrganization ? 'Carregando organização' : 'Sua organização')} />
    </>
  );
}

function LinkButton({ to, label }: { to: string; label: string }) {
  return <Link className="inline-flex h-10 items-center justify-center rounded-lg border border-border/70 bg-card/80 px-4 text-sm font-semibold text-foreground shadow-panel transition hover:border-primary/25 hover:bg-primary-subtle hover:text-primary" to={to}>{label}</Link>;
}
import { useQuery } from '@tanstack/react-query';
