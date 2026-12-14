import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  In,
  MoreThan,
  MoreThanOrEqual,
  Not,
} from 'typeorm';
import { ProjectEntity } from '../projects/infrastructure/persistence/project.entity';
import {
  ProjectScopeService,
  type ProjectActorContext,
} from '../projects/application/services/project-scope.service';
import { ProjectStatusTransitionPolicy } from '../projects/domain/services/project-status-transition.policy';
import { CompanyEntity } from '../companies/infrastructure/persistence/company.entity';
import { CompanyUnitEntity } from '../companies/infrastructure/persistence/company-unit.entity';
import {
  PreparationAnswerEntity,
  ProjectPreparationEntity,
} from '../project-preparation/preparation.entity';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../auth/domain/ports/permission-resolver.port';
import { hasAllPermissions } from '../auth/application/services/permission-access';
import {
  loadUserNames,
  userNameOf,
} from '../auth/application/services/user-names';
import {
  InventorySchedule,
  InventoryScheduleAudit,
  InventoryScheduleRow,
} from './schedule.entity';
import {
  CLEARABLE_FIELDS,
  ENTITY_FIELD,
  MAX_ROWS,
  ROW_FIELDS,
  SCHEDULE_EDIT,
  addressKey,
  conflict,
  invalid,
  normalizeValues,
} from './schedule.policy';
import type { RowField, RowValues } from './schedule.policy';
import type {
  ScheduleAddRowsDto,
  ScheduleBulkDto,
  ScheduleHistoryQuery,
  ScheduleOrderDto,
  ScheduleRowUpdateDto,
} from './schedule.dto';

type Actor = ProjectActorContext;
type Values = Record<string, string | number | null>;

/** Linha sugerida pelo kick-off (item ENDEREÇOS: unidades e quantidades). */
interface Suggestion {
  unitId: number;
  values: RowValues;
}

@Injectable()
export class ScheduleService {
  constructor(
    private readonly db: DataSource,
    private readonly scope: ProjectScopeService,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
  ) {}

  private missing(): never {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: 'Registro não encontrado neste projeto/organização',
    });
  }

  private async project(
    id: number,
    actor: Actor,
    mutate = false,
    manager = this.db.manager,
  ) {
    const row = await manager.getRepository(ProjectEntity).findOne({
      where: { id },
      ...(mutate && manager.connection.options.type === 'mysql'
        ? { lock: { mode: 'pessimistic_write' as const } }
        : {}),
    });
    if (!row) this.missing();
    this.scope.assertCanAccessProject(actor, row.organizationId);
    if (
      mutate &&
      !ProjectStatusTransitionPolicy.allowsOperationalMutation(row.status)
    )
      conflict('O estado do projeto não permite alterar o cronograma');
    return row;
  }

  private canEdit(actor: Actor) {
    return hasAllPermissions(actor, [SCHEDULE_EDIT], this.permissions);
  }

  private schedule(project: ProjectEntity, manager = this.db.manager) {
    return manager.findOneBy(InventorySchedule, {
      organizationId: project.organizationId,
      projectId: project.id,
    });
  }

  private async ensureSchedule(project: ProjectEntity, manager: EntityManager) {
    const found = await this.schedule(project, manager);
    if (found) return found;
    return manager.save(
      manager.create(InventorySchedule, {
        organizationId: project.organizationId,
        projectId: project.id,
        nextCode: 1,
        revision: 1,
        suggestedUnitIds: [],
      }),
    );
  }

  private rows(schedule: InventorySchedule, manager = this.db.manager) {
    return manager.find(InventoryScheduleRow, {
      where: {
        organizationId: schedule.organizationId,
        scheduleId: schedule.id,
      },
      order: { position: 'ASC', id: 'ASC' },
    });
  }

  private serialize(row: InventoryScheduleRow) {
    return {
      id: row.id,
      code: row.code,
      position: row.position,
      ...this.valuesOf(row),
      source_unit_id: row.sourceUnitId,
      revision: row.revision,
      updated_at: row.updatedAt,
    };
  }

  private valuesOf(row: InventoryScheduleRow): Values {
    const values: Values = {};
    for (const field of ROW_FIELDS)
      values[field] = (row as unknown as Values)[ENTITY_FIELD[field]] ?? null;
    return values;
  }

  private entityValues(values: RowValues) {
    const out: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(values))
      out[ENTITY_FIELD[field as RowField]] = value;
    return out;
  }

  private async audit(
    manager: EntityManager,
    actor: Actor,
    schedule: InventorySchedule,
    operation: string,
    changes: object,
    rowCode: number | null = null,
  ) {
    await manager.insert(InventoryScheduleAudit, {
      organizationId: schedule.organizationId,
      projectId: schedule.projectId,
      scheduleId: schedule.id,
      rowCode,
      performedById: actor.id,
      operation,
      changes,
    });
  }

  private async bumpSchedule(
    manager: EntityManager,
    schedule: InventorySchedule,
    extra: Partial<InventorySchedule> = {},
  ) {
    schedule.revision += 1;
    Object.assign(schedule, extra);
    await manager.update(
      InventorySchedule,
      { id: schedule.id, organizationId: schedule.organizationId },
      {
        revision: schedule.revision,
        nextCode: schedule.nextCode,
        suggestedUnitIds: schedule.suggestedUnitIds,
      },
    );
  }

  private async view(project: ProjectEntity, actor: Actor) {
    const schedule = await this.schedule(project);
    const rows = schedule ? await this.rows(schedule) : [];
    return {
      project_id: project.id,
      revision: schedule?.revision ?? 0,
      updated_at: schedule?.updatedAt ?? null,
      can_edit:
        (await this.canEdit(actor)) &&
        ProjectStatusTransitionPolicy.allowsOperationalMutation(project.status),
      rows: rows.map((row) => this.serialize(row)),
    };
  }

  /** Unidades do item ENDEREÇOS do kick-off do projeto, na ordem do kick-off. */
  private async suggestions(
    project: ProjectEntity,
    manager = this.db.manager,
  ): Promise<Suggestion[]> {
    const kickoff = await manager.findOne(ProjectPreparationEntity, {
      where: {
        organizationId: project.organizationId,
        projectId: project.id,
        kind: 'kickoff',
        status: Not('archived'),
      },
      order: { id: 'DESC' },
    });
    if (!kickoff || !project.companyId) return [];
    const questions = kickoff.snapshot?.questions ?? [];
    const unitsQuestion = questions.find((q) => q.type === 'unit_allocations');
    if (!unitsQuestion) return [];
    const contactQuestion =
      questions.find(
        (q) => q.id === 'project-contact' && q.type === 'contact',
      ) ?? null;
    const answers = await manager.find(PreparationAnswerEntity, {
      where: {
        organizationId: project.organizationId,
        preparationId: kickoff.id,
        questionId: In(
          [unitsQuestion.id, contactQuestion?.id].filter(
            (id): id is string => !!id,
          ),
        ),
      },
    });
    const value = (id: string | undefined) =>
      answers.find((answer) => answer.questionId === id)?.value ?? null;
    const allocations = (
      Array.isArray(value(unitsQuestion.id)) ? value(unitsQuestion.id) : []
    ) as Array<{ unit_id?: unknown; quantity?: unknown }>;
    const valid = allocations.filter(
      (item) =>
        item && Number.isInteger(item.unit_id) && Number(item.unit_id) > 0,
    );
    if (!valid.length) return [];
    const units = await manager.find(CompanyUnitEntity, {
      where: {
        id: In(valid.map((item) => Number(item.unit_id))),
        organizationId: project.organizationId,
        companyId: project.companyId,
      },
    });
    const company = await manager.findOneBy(CompanyEntity, {
      id: project.companyId,
      organizationId: project.organizationId,
    });
    const contact = value(contactQuestion?.id) as {
      name?: unknown;
      phone?: unknown;
    } | null;
    const text = (v: unknown, max: number) => {
      const s = typeof v === 'string' ? v.trim() : '';
      return s ? s.slice(0, max) : null;
    };
    const seen = new Set<number>();
    const out: Suggestion[] = [];
    for (const item of valid) {
      const unitId = Number(item.unit_id);
      const unit = units.find((u) => u.id === unitId);
      if (!unit || seen.has(unitId)) continue;
      seen.add(unitId);
      const quantity = Number(item.quantity);
      const state = unit.state?.trim().toUpperCase() ?? '';
      out.push({
        unitId,
        values: {
          company: text(company?.name, 200),
          address: text(
            [unit.address?.trim(), unit.number?.trim()]
              .filter(Boolean)
              .join(', ') || unit.name,
            500,
          ),
          state: /^[A-Z]{2}$/.test(state) ? state : null,
          city: text(unit.city, 120),
          expected_quantity:
            Number.isInteger(quantity) && quantity >= 0 ? quantity : null,
          contact: text(contact?.name, 200),
          phone: text(contact?.phone, 60),
          status: 'waiting',
        },
      });
    }
    return out;
  }

  private async insertRows(
    manager: EntityManager,
    schedule: InventorySchedule,
    actor: Actor,
    items: Array<{ code?: number; values: RowValues; unitId?: number | null }>,
    position?: number,
  ) {
    const count = await manager.count(InventoryScheduleRow, {
      where: {
        organizationId: schedule.organizationId,
        scheduleId: schedule.id,
      },
    });
    if (count + items.length > MAX_ROWS)
      invalid(`O cronograma aceita até ${MAX_ROWS} linhas`);
    const at =
      position == null ? count + 1 : Math.min(Math.max(position, 0), count) + 1;
    if (at <= count)
      await manager.increment(
        InventoryScheduleRow,
        {
          organizationId: schedule.organizationId,
          scheduleId: schedule.id,
          position: MoreThanOrEqual(at),
        },
        'position',
        items.length,
      );
    const created: InventoryScheduleRow[] = [];
    for (const [index, item] of items.entries()) {
      const code = item.code ?? schedule.nextCode++;
      created.push(
        await manager.save(
          manager.create(InventoryScheduleRow, {
            organizationId: schedule.organizationId,
            projectId: schedule.projectId,
            scheduleId: schedule.id,
            code,
            position: at + index,
            status: 'waiting',
            ...this.entityValues(item.values),
            sourceUnitId: item.unitId ?? null,
            revision: 1,
            updatedById: actor.id,
          }),
        ),
      );
    }
    return created;
  }

  /**
   * Acrescenta as unidades do kick-off ainda não sugeridas. Cada unidade entra uma
   * única vez; se já houver linha com o mesmo endereço, só fica marcada como sugerida.
   */
  private async applySuggestions(
    manager: EntityManager,
    project: ProjectEntity,
    schedule: InventorySchedule,
    actor: Actor,
  ) {
    const pending = (await this.suggestions(project, manager)).filter(
      (s) => !schedule.suggestedUnitIds.includes(s.unitId),
    );
    if (!pending.length) return 0;
    const existing = new Set(
      (await this.rows(schedule, manager)).map((row) =>
        addressKey(row.address),
      ),
    );
    const add = pending.filter((s) => {
      const key = addressKey(s.values.address as string | null);
      if (key && existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    schedule.suggestedUnitIds = [
      ...schedule.suggestedUnitIds,
      ...pending.map((s) => s.unitId),
    ];
    const created = add.length
      ? await this.insertRows(
          manager,
          schedule,
          actor,
          add.map((s) => ({ values: s.values, unitId: s.unitId })),
        )
      : [];
    await this.bumpSchedule(manager, schedule);
    if (created.length)
      await this.audit(manager, actor, schedule, 'SUGGESTION_APPLIED', {
        codes: created.map((row) => row.code),
        unit_ids: add.map((s) => s.unitId),
      });
    return created.length;
  }

  /** Leitura do cronograma. Para quem edita, acrescenta antes as unidades novas do kick-off. */
  async get(projectId: number, actor: Actor) {
    const project = await this.project(projectId, actor);
    if (
      (await this.canEdit(actor)) &&
      ProjectStatusTransitionPolicy.allowsOperationalMutation(project.status)
    ) {
      const schedule = await this.schedule(project);
      const suggested = schedule?.suggestedUnitIds ?? [];
      const pending = (await this.suggestions(project)).some(
        (s) => !suggested.includes(s.unitId),
      );
      if (pending)
        await this.db.transaction(async (manager) => {
          const locked = await this.project(projectId, actor, true, manager);
          await this.applySuggestions(
            manager,
            locked,
            await this.ensureSchedule(locked, manager),
            actor,
          );
        });
    }
    return this.view(project, actor);
  }

  async addRows(projectId: number, dto: ScheduleAddRowsDto, actor: Actor) {
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const schedule = await this.ensureSchedule(project, manager);
      const codes = dto.rows
        .map((row) => row.code)
        .filter((code): code is number => code != null);
      if (codes.length) {
        if (new Set(codes).size !== codes.length)
          invalid('Código Investor repetido');
        if (codes.some((code) => code >= schedule.nextCode))
          invalid('Código Investor ainda não usado neste cronograma');
        const taken = await manager.count(InventoryScheduleRow, {
          where: {
            organizationId: schedule.organizationId,
            scheduleId: schedule.id,
            code: In(codes),
          },
        });
        if (taken) conflict('Esta linha já está no cronograma');
      }
      const created = await this.insertRows(
        manager,
        schedule,
        actor,
        dto.rows.map((row) => ({
          code: row.code,
          values: normalizeValues(row.values ?? {}),
        })),
        dto.position,
      );
      await this.bumpSchedule(manager, schedule);
      for (const row of created)
        await this.audit(
          manager,
          actor,
          schedule,
          'ROW_CREATED',
          { values: this.valuesOf(row), restored: codes.includes(row.code) },
          row.code,
        );
      return {
        revision: schedule.revision,
        rows: created.map((row) => this.serialize(row)),
      };
    });
  }

  private async lockedRow(
    manager: EntityManager,
    project: ProjectEntity,
    rowId: number,
  ) {
    const schedule = await this.schedule(project, manager);
    if (!schedule) this.missing();
    const row = await manager.findOneBy(InventoryScheduleRow, {
      id: rowId,
      organizationId: project.organizationId,
      scheduleId: schedule.id,
    });
    if (!row) this.missing();
    return { schedule, row };
  }

  async updateRow(
    projectId: number,
    rowId: number,
    dto: ScheduleRowUpdateDto,
    actor: Actor,
  ) {
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const { schedule, row } = await this.lockedRow(manager, project, rowId);
      if (row.revision !== dto.revision)
        conflict('Esta linha foi alterada por outro usuário. Recarregue.', {
          row: this.serialize(row),
        });
      const next = normalizeValues(dto.values);
      const before = this.valuesOf(row);
      const changes: Record<string, { before: unknown; after: unknown }> = {};
      for (const [field, value] of Object.entries(next))
        if (before[field] !== value)
          changes[field] = { before: before[field], after: value };
      if (!Object.keys(changes).length) return this.serialize(row);
      const result = await manager.update(
        InventoryScheduleRow,
        {
          id: row.id,
          organizationId: row.organizationId,
          revision: row.revision,
        },
        {
          ...this.entityValues(
            Object.fromEntries(
              Object.keys(changes).map((f) => [f, next[f as RowField]]),
            ),
          ),
          revision: row.revision + 1,
          updatedById: actor.id,
        },
      );
      if (result.affected !== 1)
        conflict('Esta linha foi alterada por outro usuário. Recarregue.');
      await this.audit(
        manager,
        actor,
        schedule,
        'ROW_UPDATED',
        { fields: changes },
        row.code,
      );
      return this.serialize(
        await manager.findOneByOrFail(InventoryScheduleRow, { id: row.id }),
      );
    });
  }

  async deleteRow(
    projectId: number,
    rowId: number,
    revision: number,
    actor: Actor,
  ) {
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const { schedule, row } = await this.lockedRow(manager, project, rowId);
      if (row.revision !== revision)
        conflict('Esta linha foi alterada por outro usuário. Recarregue.', {
          row: this.serialize(row),
        });
      const result = await manager.delete(InventoryScheduleRow, {
        id: row.id,
        organizationId: row.organizationId,
        revision,
      });
      if (result.affected !== 1)
        conflict('Esta linha foi alterada por outro usuário. Recarregue.');
      await manager.decrement(
        InventoryScheduleRow,
        {
          organizationId: schedule.organizationId,
          scheduleId: schedule.id,
          position: MoreThan(row.position),
        },
        'position',
        1,
      );
      await this.bumpSchedule(manager, schedule);
      await this.audit(
        manager,
        actor,
        schedule,
        'ROW_DELETED',
        { values: this.valuesOf(row), position: row.position },
        row.code,
      );
      return { revision: schedule.revision };
    });
  }

  /** Situação em lote ou "Limpar conteúdo" (mantém a situação e o Código Investor). */
  async bulk(projectId: number, dto: ScheduleBulkDto, actor: Actor) {
    if (dto.action === 'status' && !dto.status) invalid('Informe a situação');
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const schedule = await this.schedule(project, manager);
      if (!schedule) this.missing();
      const ids = dto.rows.map((row) => row.id);
      if (new Set(ids).size !== ids.length) invalid('Linha repetida');
      const rows = await manager.find(InventoryScheduleRow, {
        where: {
          id: In(ids),
          organizationId: project.organizationId,
          scheduleId: schedule.id,
        },
      });
      if (rows.length !== ids.length) this.missing();
      const stale = dto.rows.filter(
        (ref) =>
          rows.find((row) => row.id === ref.id)!.revision !== ref.revision,
      );
      if (stale.length)
        conflict(
          stale.length === 1
            ? 'Uma das linhas foi alterada por outro usuário. Recarregue.'
            : `${stale.length} linhas foram alteradas por outro usuário. Recarregue.`,
          { row_ids: stale.map((ref) => ref.id) },
        );
      const patch: RowValues =
        dto.action === 'status'
          ? { status: dto.status! }
          : Object.fromEntries(CLEARABLE_FIELDS.map((f) => [f, null]));
      const before: Array<{ code: number; values: Values }> = [];
      for (const row of rows) {
        before.push({ code: row.code, values: this.valuesOf(row) });
        const result = await manager.update(
          InventoryScheduleRow,
          {
            id: row.id,
            organizationId: row.organizationId,
            revision: row.revision,
          },
          {
            ...this.entityValues(patch),
            revision: row.revision + 1,
            updatedById: actor.id,
          },
        );
        if (result.affected !== 1)
          conflict(
            'Uma das linhas foi alterada por outro usuário. Recarregue.',
          );
      }
      await this.audit(
        manager,
        actor,
        schedule,
        dto.action === 'status' ? 'ROWS_STATUS_CHANGED' : 'ROWS_CLEARED',
        dto.action === 'status'
          ? {
              status: dto.status,
              rows: before.map((b) => ({
                code: b.code,
                before: b.values.status,
              })),
            }
          : { rows: before },
        rows.length === 1 ? rows[0].code : null,
      );
      const updated = await manager.find(InventoryScheduleRow, {
        where: { id: In(ids), organizationId: project.organizationId },
      });
      return {
        rows: ids.map((id) =>
          this.serialize(updated.find((r) => r.id === id)!),
        ),
      };
    });
  }

  /** Nova ordem das linhas (arrastar). Exige a revisão atual da lista. */
  async reorder(projectId: number, dto: ScheduleOrderDto, actor: Actor) {
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const schedule = await this.schedule(project, manager);
      if (!schedule) this.missing();
      if (schedule.revision !== dto.revision) conflict();
      const rows = await this.rows(schedule, manager);
      const ids = new Set(dto.row_ids);
      if (
        ids.size !== dto.row_ids.length ||
        rows.length !== ids.size ||
        rows.some((row) => !ids.has(row.id))
      )
        conflict();
      for (const [index, id] of dto.row_ids.entries()) {
        const row = rows.find((r) => r.id === id)!;
        if (row.position !== index + 1)
          await manager.update(
            InventoryScheduleRow,
            { id, organizationId: project.organizationId },
            { position: index + 1 },
          );
      }
      await this.bumpSchedule(manager, schedule);
      await this.audit(manager, actor, schedule, 'ROWS_REORDERED', {
        before: rows.map((row) => row.code),
        after: dto.row_ids.map((id) => rows.find((r) => r.id === id)!.code),
      });
      return this.viewIn(manager, project, schedule, actor);
    });
  }

  /**
   * Restaurar sugestão: apaga todas as linhas e a lista do que já foi sugerido e monta
   * de novo pelo kick-off. A numeração do Código Investor recomeça, como no Netlify.
   */
  async restoreSuggestion(projectId: number, revision: number, actor: Actor) {
    return this.db.transaction(async (manager) => {
      const project = await this.project(projectId, actor, true, manager);
      const schedule = await this.ensureSchedule(project, manager);
      if (schedule.revision !== revision) conflict();
      const removed = await this.rows(schedule, manager);
      if (removed.length)
        await manager.delete(InventoryScheduleRow, {
          organizationId: schedule.organizationId,
          scheduleId: schedule.id,
        });
      schedule.nextCode = 1;
      schedule.suggestedUnitIds = [];
      const added = await this.applySuggestions(
        manager,
        project,
        schedule,
        actor,
      );
      if (!added) await this.bumpSchedule(manager, schedule);
      await this.audit(manager, actor, schedule, 'SUGGESTION_RESTORED', {
        removed: removed.map((row) => ({
          code: row.code,
          values: this.valuesOf(row),
        })),
        added,
      });
      return this.viewIn(manager, project, schedule, actor);
    });
  }

  private async viewIn(
    manager: EntityManager,
    project: ProjectEntity,
    schedule: InventorySchedule,
    actor: Actor,
  ) {
    const rows = await this.rows(schedule, manager);
    return {
      project_id: project.id,
      revision: schedule.revision,
      updated_at: schedule.updatedAt,
      can_edit:
        (await this.canEdit(actor)) &&
        ProjectStatusTransitionPolicy.allowsOperationalMutation(project.status),
      rows: rows.map((row) => this.serialize(row)),
    };
  }

  async history(projectId: number, query: ScheduleHistoryQuery, actor: Actor) {
    const project = await this.project(projectId, actor);
    const schedule = await this.schedule(project);
    if (!schedule)
      return {
        items: [],
        total: 0,
        page: query.page,
        page_size: query.page_size,
      };
    const [items, total] = await this.db.manager.findAndCount(
      InventoryScheduleAudit,
      {
        where: {
          organizationId: schedule.organizationId,
          scheduleId: schedule.id,
        },
        order: { id: 'DESC' },
        skip: (query.page - 1) * query.page_size,
        take: query.page_size,
      },
    );
    const names = await loadUserNames(
      this.db.manager,
      items.map((item) => item.performedById),
    );
    return {
      items: items.map((item) => ({
        id: item.id,
        operation: item.operation,
        row_code: item.rowCode,
        changes: item.changes,
        performed_by_id: item.performedById,
        performed_by_name: userNameOf(names, item.performedById),
        created_at: item.createdAt,
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }
}
