import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { PinoLogger } from 'nestjs-pino';
import { ProjectEntity } from '../projects/infrastructure/persistence/project.entity';
import { CompanyEntity } from '../companies/infrastructure/persistence/company.entity';
import {
  ProjectScopeService,
  type ProjectActorContext,
} from '../projects/application/services/project-scope.service';
import { ProjectStatusTransitionPolicy } from '../projects/domain/services/project-status-transition.policy';
import { ProjectActivationHooks } from '../projects/application/services/project-activation-hooks';
import { ProjectStatus } from '../projects/domain/enums/project-status.enum';
import {
  FieldAudit,
  FieldChecklist,
  FieldProjectHighlight,
  FieldTask,
  FieldTemplate,
  type FieldHighlightColor,
} from './field.entity';
import { conflict, invalid } from './field.policy';
import { FieldService } from './field.service';

type Actor = ProjectActorContext;

/** Chave do comando que cria o check list automático: a regra única do banco
 * (organização, projeto, chave) garante no máximo uma criação automática por projeto. */
export const AUTO_CHECKLIST_COMMAND = 'auto-field-checklist-v1';

const OPERATIONAL: ProjectStatus[] = Object.values(ProjectStatus).filter(
  (status) => ProjectStatusTransitionPolicy.allowsOperationalMutation(status),
);
const HIGHLIGHT_RANK: Record<string, number> = { yellow: 0, purple: 1 };

function searchKey(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
function yearOf(value: Date | string | null | undefined) {
  if (!value) return null;
  const text = value instanceof Date ? value.toISOString() : String(value);
  const year = Number(text.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

export interface FieldOverviewQuery {
  search?: string;
  pending_only?: boolean;
  organization_id?: number;
  page: number;
  page_size: number;
}

/**
 * Lista geral de Pendências - Campo (como no sistema anterior): um registro por projeto em
 * operação (rascunho, ativo ou pausado) com a situação do check list de campo, o destaque da
 * equipe e os indicadores. Também cria o check list automático (ativação do projeto e abertura
 * da lista) e grava o destaque amarelo/roxo.
 */
@Injectable()
export class FieldOverviewService implements OnModuleInit {
  constructor(
    private readonly db: DataSource,
    private readonly scope: ProjectScopeService,
    private readonly activation: ProjectActivationHooks,
    private readonly field: FieldService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(FieldOverviewService.name);
  }

  onModuleInit() {
    // Check list de campo automático quando o projeto é ativado (decisão D9, 15/12/2026).
    this.activation.register('field-checklist', async (event) => {
      await this.ensureProject(
        event.organizationId,
        event.projectId,
        event.actor,
      );
    });
  }

  private organizationOf(actor: Actor, requested?: number) {
    return this.scope.resolveOrganizationFilter(actor, requested);
  }

  private operationalProjects(organizationId: number) {
    return this.db.getRepository(ProjectEntity).find({
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        companyId: true,
        startDate: true,
        createdAt: true,
      },
      where: { organizationId, status: In(OPERATIONAL) },
    });
  }

  /** Check list vigente de cada projeto: o mais recente não arquivado. */
  private async currentChecklists(
    organizationId: number,
    projectIds: number[],
  ) {
    const current = new Map<number, FieldChecklist>();
    if (!projectIds.length) return current;
    const rows = await this.db.getRepository(FieldChecklist).find({
      select: {
        id: true,
        projectId: true,
        status: true,
        revision: true,
        completedAt: true,
        title: true,
      },
      where: {
        organizationId,
        projectId: In(projectIds),
        status: Not('archived'),
      },
      order: { id: 'DESC' },
    });
    for (const row of rows)
      if (!current.has(row.projectId)) current.set(row.projectId, row);
    return current;
  }

  /** Progresso para a conclusão: tarefas obrigatórias aplicáveis resolvidas / total. */
  private async progress(organizationId: number, checklistIds: number[]) {
    const result = new Map<number, { done: number; total: number }>();
    if (!checklistIds.length) return result;
    const rows = await this.db
      .getRepository(FieldTask)
      .createQueryBuilder('task')
      .select('task.checklist_id', 'checklistId')
      .addSelect('COUNT(*)', 'total')
      .addSelect(
        "SUM(CASE WHEN task.state IN ('completed','not_applicable') THEN 1 ELSE 0 END)",
        'done',
      )
      .where('task.organization_id = :organizationId', { organizationId })
      .andWhere('task.checklist_id IN (:...ids)', { ids: checklistIds })
      .andWhere('task.required = :required AND task.applicable = :applies', {
        required: true,
        applies: true,
      })
      .groupBy('task.checklist_id')
      .getRawMany<{ checklistId: string; total: string; done: string }>();
    for (const row of rows)
      result.set(Number(row.checklistId), {
        done: Number(row.done ?? 0),
        total: Number(row.total ?? 0),
      });
    return result;
  }

  async list(query: FieldOverviewQuery, actor: Actor) {
    const organizationId = this.organizationOf(actor, query.organization_id);
    const page = { page: query.page, page_size: query.page_size };
    const empty = { open_projects: 0, in_progress: 0, completed: 0 };
    if (!organizationId)
      return { items: [], ...page, total: 0, total_pages: 0, kpis: empty };
    const projects = await this.operationalProjects(organizationId);
    const ids = projects.map((project) => project.id);
    const companyIds = [
      ...new Set(projects.map((p) => p.companyId).filter((id) => id !== null)),
    ];
    const [companies, checklists, highlights] = await Promise.all([
      companyIds.length
        ? this.db.getRepository(CompanyEntity).find({
            select: { id: true, name: true, state: true },
            where: { organizationId, id: In(companyIds) },
          })
        : Promise.resolve([]),
      this.currentChecklists(organizationId, ids),
      ids.length
        ? this.db.getRepository(FieldProjectHighlight).find({
            where: { organizationId, projectId: In(ids) },
          })
        : Promise.resolve([]),
    ]);
    const companyOf = new Map(companies.map((c) => [c.id, c]));
    const highlightOf = new Map(highlights.map((h) => [h.projectId, h]));
    const rows = projects.map((project) => {
      const company = project.companyId
        ? companyOf.get(project.companyId)
        : undefined;
      const checklist = checklists.get(project.id) ?? null;
      const highlight = highlightOf.get(project.id) ?? null;
      return {
        project,
        company,
        checklist,
        highlight,
        complete: checklist?.status === 'completed',
      };
    });
    const kpis = {
      open_projects: rows.length,
      in_progress: rows.filter((row) => !row.complete).length,
      completed: rows.filter((row) => row.complete).length,
    };
    const term = query.search ? searchKey(query.search) : '';
    const filtered = rows.filter((row) => {
      if (query.pending_only && row.complete) return false;
      if (!term) return true;
      return searchKey(
        [
          row.project.name,
          row.project.code ?? '',
          row.company?.name ?? '',
          row.company?.state ?? '',
          String(yearOf(row.project.startDate ?? row.project.createdAt) ?? ''),
        ].join(' '),
      ).includes(term);
    });
    // Ordem do sistema anterior: amarelo → roxo → demais; dentro de cada faixa, check list
    // incompleto primeiro e, depois, ordem alfabética.
    filtered.sort((a, b) => {
      const rank = (row: (typeof rows)[number]) =>
        HIGHLIGHT_RANK[row.highlight?.color ?? ''] ?? 2;
      return (
        rank(a) - rank(b) ||
        Number(a.complete) - Number(b.complete) ||
        a.project.name.localeCompare(b.project.name, 'pt-BR')
      );
    });
    const start = (query.page - 1) * query.page_size;
    const slice = filtered.slice(start, start + query.page_size);
    const progress = await this.progress(
      organizationId,
      slice.flatMap((row) => (row.checklist ? [row.checklist.id] : [])),
    );
    return {
      items: slice.map((row) => ({
        project_id: row.project.id,
        project_name: row.project.name,
        project_code: row.project.code,
        project_status: row.project.status,
        company_name: row.company?.name ?? null,
        state: row.company?.state ?? null,
        year: yearOf(row.project.startDate ?? row.project.createdAt),
        checklist: row.checklist
          ? {
              id: row.checklist.id,
              title: row.checklist.title,
              status: row.checklist.status,
              revision: row.checklist.revision,
              completed_at: row.checklist.completedAt,
              ...(progress.get(row.checklist.id) ?? { done: 0, total: 0 }),
            }
          : null,
        highlight: {
          color: row.highlight?.color ?? null,
          revision: row.highlight?.revision ?? 0,
        },
      })),
      ...page,
      total: filtered.length,
      total_pages: Math.ceil(filtered.length / query.page_size),
      kpis,
    };
  }

  /** Projetos em operação cujo check list de campo ainda não está 100% (aviso do menu). */
  async openSummary(actor: Actor) {
    if (!actor.organizationId) return { open: 0 };
    const projects = await this.operationalProjects(actor.organizationId);
    const checklists = await this.currentChecklists(
      actor.organizationId,
      projects.map((project) => project.id),
    );
    return {
      open: projects.filter(
        (project) => checklists.get(project.id)?.status !== 'completed',
      ).length,
    };
  }

  /**
   * Cria o check list de campo de cada projeto em operação que ainda não tem um, com o modelo
   * de campo mais recente da organização. Idempotente: projeto com check list (não arquivado)
   * é ignorado e a chave única de comando impede uma segunda criação automática. Sem modelo,
   * não faz nada.
   */
  async ensure(actor: Actor, requested?: number) {
    const organizationId = this.organizationOf(actor, requested);
    if (!organizationId) invalid('Informe a organização');
    const projects = await this.operationalProjects(organizationId);
    const checklists = await this.currentChecklists(
      organizationId,
      projects.map((project) => project.id),
    );
    let created = 0;
    for (const project of projects) {
      if (checklists.has(project.id)) continue;
      if (await this.ensureProject(organizationId, project.id, actor))
        created++;
    }
    return { created };
  }

  private async ensureProject(
    organizationId: number,
    projectId: number,
    actor: Actor,
  ) {
    const existing = await this.db.getRepository(FieldChecklist).count({
      where: { organizationId, projectId, status: Not('archived') },
    });
    if (existing) return false;
    const template = await this.db.getRepository(FieldTemplate).findOne({
      where: { organizationId, archivedAt: IsNull() },
      order: { id: 'DESC' },
    });
    if (!template) return false;
    try {
      await this.field.create(
        projectId,
        {
          template_id: template.id,
          title: template.name.slice(0, 200),
          command_key: AUTO_CHECKLIST_COMMAND,
        },
        actor,
      );
      return true;
    } catch (error) {
      // Corrida com outra criação automática ou check list automático já arquivado: a
      // chave única de comando recusa a segunda; nada a fazer.
      this.logger.debug({
        operation: 'FIELD_AUTO_CHECKLIST',
        organizationId,
        projectId,
        result: 'SKIPPED',
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Destaque amarelo/roxo da linha (null tira). Repetir a mesma cor não muda nada; revisão
   * diferente da gravada é recusada (409) para não sobrescrever alteração mais recente.
   */
  async setHighlight(
    projectId: number,
    dto: { color: FieldHighlightColor | null; revision: number },
    actor: Actor,
  ) {
    return this.db.transaction(async (manager) => {
      const project = await manager
        .getRepository(ProjectEntity)
        .findOneBy({ id: projectId });
      if (!project)
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Registro não encontrado neste projeto/organização',
        });
      this.scope.assertCanAccessProject(actor, project.organizationId);
      if (
        !ProjectStatusTransitionPolicy.allowsOperationalMutation(project.status)
      )
        conflict('O estado do projeto bloqueia alterações de campo');
      const where = { organizationId: project.organizationId, projectId };
      const row = await manager.findOneBy(FieldProjectHighlight, where);
      const before = row?.color ?? null;
      if ((row?.revision ?? 0) !== dto.revision)
        conflict('O destaque foi alterado por outro usuário; atualize a lista');
      if (before === dto.color)
        return { color: before, revision: row?.revision ?? 0 };
      let revision: number;
      if (!row) {
        try {
          await manager.save(
            FieldProjectHighlight,
            manager.create(FieldProjectHighlight, {
              ...where,
              color: dto.color,
              revision: 1,
              updatedById: actor.id,
            }),
          );
        } catch {
          conflict(
            'O destaque foi alterado por outro usuário; atualize a lista',
          );
        }
        revision = 1;
      } else {
        const result = await manager.update(
          FieldProjectHighlight,
          { ...where, revision: row.revision },
          {
            color: dto.color,
            revision: row.revision + 1,
            updatedById: actor.id,
          },
        );
        if (result.affected !== 1)
          conflict(
            'O destaque foi alterado por outro usuário; atualize a lista',
          );
        revision = row.revision + 1;
      }
      await manager.save(
        FieldAudit,
        manager.create(FieldAudit, {
          organizationId: project.organizationId,
          projectId,
          checklistId: null,
          templateId: null,
          performedById: actor.id,
          operation: 'HIGHLIGHT_SET',
          changes: { color: { before, after: dto.color } },
        }),
      );
      return { color: dto.color, revision };
    });
  }
}
