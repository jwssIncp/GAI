import { ProjectStatusBlocksOperationError } from '../errors/project-status-blocks-operation.error';
import { ProjectType } from '../enums/project-type.enum';
import { ProjectOpenReason } from '../enums/project-open-reason.enum';
import { ProjectStatus } from '../enums/project-status.enum';
import {
  ProjectStatusAction,
  ProjectStatusTransitionPolicy,
} from '../services/project-status-transition.policy';

export type JsonRecord = Record<string, unknown>;

export interface ProjectProps {
  id: number;
  organizationId: number;
  companyId: number;
  name: string;
  code?: string | null;
  projectType?: ProjectType | null;
  responsibleUserId?: number | null;
  planningResponsibleUserId?: number | null;
  planningNotes?: string | null;
  openReason?: ProjectOpenReason | null;
  companyName?: string | null;
  responsibleUserName?: string | null;
  planningResponsibleUserName?: string | null;
  createdByName?: string | null;
  description: string | null;
  status: ProjectStatus;
  startDate: Date | null;
  endDate: Date | null;
  finishedAt: Date | null;
  settings: JsonRecord | null;
  metadata: JsonRecord | null;
  createdById: number | null;
  updatedById: number | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export class Project {
  constructor(private readonly props: ProjectProps) {
    this.assertDateRange(props.startDate, props.endDate);
  }

  get id(): number {
    return this.props.id;
  }

  get organizationId(): number {
    return this.props.organizationId;
  }

  get name(): string {
    return this.props.name;
  }

  get companyId(): number {
    return this.props.companyId;
  }

  get code(): string | null {
    return this.props.code ?? null;
  }
  get projectType(): ProjectType | null {
    return this.props.projectType ?? null;
  }
  get responsibleUserId(): number | null {
    return this.props.responsibleUserId ?? null;
  }
  get planningResponsibleUserId(): number | null {
    return this.props.planningResponsibleUserId ?? null;
  }
  get planningNotes(): string | null {
    return this.props.planningNotes ?? null;
  }
  get openReason(): ProjectOpenReason | null {
    return this.props.openReason ?? null;
  }
  get createdByName(): string | null {
    return this.props.createdByName ?? null;
  }
  get companyName(): string | null {
    return this.props.companyName ?? null;
  }
  get responsibleUserName(): string | null {
    return this.props.responsibleUserName ?? null;
  }
  get planningResponsibleUserName(): string | null {
    return this.props.planningResponsibleUserName ?? null;
  }

  get description(): string | null {
    return this.props.description;
  }

  get status(): ProjectStatus {
    return this.props.status;
  }

  get startDate(): Date | null {
    return this.props.startDate;
  }

  get endDate(): Date | null {
    return this.props.endDate;
  }

  get finishedAt(): Date | null {
    return this.props.finishedAt;
  }

  get settings(): JsonRecord | null {
    return this.props.settings;
  }

  get metadata(): JsonRecord | null {
    return this.props.metadata;
  }

  get createdById(): number | null {
    return this.props.createdById;
  }

  get updatedById(): number | null {
    return this.props.updatedById;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get deletedAt(): Date | null {
    return this.props.deletedAt;
  }

  blocksOperationalMutation(): boolean {
    return !ProjectStatusTransitionPolicy.allowsOperationalMutation(
      this.props.status,
    );
  }

  updateFields(fields: {
    name?: string;
    projectType?: ProjectType | null;
    responsibleUserId?: number | null;
    planningResponsibleUserId?: number | null;
    planningNotes?: string | null;
    openReason?: ProjectOpenReason | null;
    description?: string | null;
    startDate?: Date | null;
    endDate?: Date | null;
    updatedById: number | null;
  }): Record<string, { before: unknown; after: unknown }> {
    if (this.blocksOperationalMutation()) {
      throw new ProjectStatusBlocksOperationError();
    }

    const nextStartDate =
      fields.startDate !== undefined ? fields.startDate : this.props.startDate;
    const nextEndDate =
      fields.endDate !== undefined ? fields.endDate : this.props.endDate;
    this.assertDateRange(nextStartDate, nextEndDate);

    const changes: Record<string, { before: unknown; after: unknown }> = {};

    this.applyChange(changes, 'project_type', fields.projectType, (value) => {
      this.props.projectType = value;
    });
    this.applyChange(
      changes,
      'responsible_user_id',
      fields.responsibleUserId,
      (value) => {
        this.props.responsibleUserId = value;
      },
    );
    this.applyChange(
      changes,
      'planning_responsible_user_id',
      fields.planningResponsibleUserId,
      (value) => {
        this.props.planningResponsibleUserId = value;
      },
    );
    this.applyChange(
      changes,
      'planning_notes',
      fields.planningNotes,
      (value) => {
        this.props.planningNotes = value;
      },
    );
    this.applyChange(changes, 'open_reason', fields.openReason, (value) => {
      this.props.openReason = value;
    });
    this.applyChange(changes, 'name', fields.name, (value) => {
      this.props.name = value;
    });
    this.applyChange(changes, 'description', fields.description, (value) => {
      this.props.description = value;
    });
    this.applyChange(changes, 'start_date', fields.startDate, (value) => {
      this.props.startDate = value;
    });
    this.applyChange(changes, 'end_date', fields.endDate, (value) => {
      this.props.endDate = value;
    });

    if (Object.keys(changes).length > 0) {
      this.props.updatedById = fields.updatedById;
    }

    return changes;
  }

  deactivate(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('deactivate', actorId, new Date());
  }

  reactivate(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('reactivate', actorId, new Date());
  }

  activate(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('activate', actorId, new Date());
  }

  pause(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('pause', actorId, new Date());
  }

  resume(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('resume', actorId, new Date());
  }

  finish(
    actorId: number | null,
    now: Date,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('finish', actorId, now);
  }

  cancel(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('cancel', actorId, new Date());
  }

  archive(
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    return this.applyStatusAction('archive', actorId, new Date());
  }

  applyStatusAction(
    action: ProjectStatusAction,
    actorId: number | null,
    now: Date,
  ): Record<string, { before: unknown; after: unknown }> {
    const rule = ProjectStatusTransitionPolicy.resolve(
      this.props.status,
      action,
    );
    const changes = this.changeStatus(rule.to, actorId);
    if (action === 'finish') {
      changes.finished_at = { before: this.props.finishedAt, after: now };
      this.props.finishedAt = now;
    }
    return changes;
  }

  toProps(): ProjectProps {
    return { ...this.props };
  }

  private changeStatus(
    status: ProjectStatus,
    actorId: number | null,
  ): Record<string, { before: unknown; after: unknown }> {
    const before = this.props.status;
    if (before === status) {
      throw new ProjectStatusBlocksOperationError();
    }
    this.props.status = status;
    this.props.updatedById = actorId;
    return { status: { before, after: status } };
  }

  private assertDateRange(startDate: Date | null, endDate: Date | null): void {
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
      throw new Error(
        'A data de término não pode ser anterior à data de início.',
      );
    }
  }

  private applyChange<T>(
    changes: Record<string, { before: unknown; after: unknown }>,
    key: string,
    value: T | undefined,
    apply: (value: T) => void,
  ): void {
    if (value === undefined) {
      return;
    }
    const current = this.props[this.toPropKey(key)];
    if (JSON.stringify(current) === JSON.stringify(value)) {
      return;
    }
    changes[key] = { before: current, after: value };
    apply(value);
  }

  private toPropKey(key: string): keyof ProjectProps {
    const map: Record<string, keyof ProjectProps> = {
      name: 'name',
      code: 'code',
      project_type: 'projectType',
      responsible_user_id: 'responsibleUserId',
      planning_responsible_user_id: 'planningResponsibleUserId',
      planning_notes: 'planningNotes',
      open_reason: 'openReason',
      company_id: 'companyId',
      description: 'description',
      start_date: 'startDate',
      end_date: 'endDate',
    };
    return map[key] ?? 'name';
  }
}
