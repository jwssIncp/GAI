import { CIVIL_DATE_TRANSFORMER } from '../../common/persistence/civil-date.transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  FOREIGN_KEY_COLUMN,
  PRIMARY_KEY_COLUMN,
} from '../../common/persistence/entity-id.columns';
import type {
  AnswerState,
  EmailTemplate,
  PreparationKind,
  PreparationQuestion,
  PreparationSnapshot,
  PreparationStatus,
  PreparationValue,
} from './domain/preparation.types';

abstract class OrganizationRecord {
  @PrimaryGeneratedColumn(PRIMARY_KEY_COLUMN) id!: number;
  @Column({ name: 'organization_id', ...FOREIGN_KEY_COLUMN })
  organizationId!: number;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}
@Entity('preparation_templates')
@Index('idx_preparation_templates_org_kind', ['organizationId', 'kind'])
export class PreparationTemplateEntity extends OrganizationRecord {
  @Column({ type: 'varchar', length: 200 }) name!: string;
  @Column({ type: 'varchar', length: 30 }) kind!: PreparationKind;
  @Column({ name: 'current_version', type: 'int', default: 1 })
  currentVersion!: number;
  @Column({
    name: 'archived_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  archivedAt!: Date | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
@Entity('preparation_template_versions')
@Index('uq_preparation_template_version', ['templateId', 'version'], {
  unique: true,
})
export class PreparationTemplateVersionEntity extends OrganizationRecord {
  @Column({ name: 'template_id', ...FOREIGN_KEY_COLUMN }) templateId!: number;
  @Column({ type: 'int' }) version!: number;
  @Column({ type: 'varchar', length: 200 }) name!: string;
  @Column({ type: 'json' }) questions!: PreparationQuestion[];
  /** E-mail ao cliente desta versão do modelo (tópicos, textos e pendências). */
  @Column({ type: 'json', nullable: true }) email!: EmailTemplate | null;
  /** Mensagem ao técnico desta versão do modelo (WhatsApp). */
  @Column({ type: 'json', nullable: true }) guidance!: EmailTemplate | null;
  /** Mensagem do grupo de WhatsApp desta versão do modelo. */
  @Column({ name: 'group_message', type: 'json', nullable: true })
  groupMessage!: EmailTemplate | null;
  @Column({ name: 'created_by_id', ...FOREIGN_KEY_COLUMN })
  createdById!: number;
}
@Entity('project_preparations')
@Index('idx_project_preparations_scope', [
  'organizationId',
  'projectId',
  'kind',
])
export class ProjectPreparationEntity extends OrganizationRecord {
  @Column({ name: 'project_id', ...FOREIGN_KEY_COLUMN }) projectId!: number;
  @Column({ name: 'template_version_id', ...FOREIGN_KEY_COLUMN })
  templateVersionId!: number;
  @Column({ type: 'varchar', length: 30 }) kind!: PreparationKind;
  @Column({ type: 'varchar', length: 200 }) title!: string;
  @Column({ type: 'json' }) snapshot!: PreparationSnapshot;
  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status!: PreparationStatus;
  @Column({ type: 'int', default: 1 }) revision!: number;
  @Column({
    name: 'responsible_user_id',
    ...FOREIGN_KEY_COLUMN,
    nullable: true,
  })
  responsibleUserId!: number | null;
  @Column({
    name: 'scheduled_date',
    type: 'date',
    nullable: true,
    transformer: CIVIL_DATE_TRANSFORMER,
  })
  scheduledDate!: string | null;
  @Column({
    name: 'due_date',
    type: 'date',
    nullable: true,
    transformer: CIVIL_DATE_TRANSFORMER,
  })
  dueDate!: string | null;
  @Column({ type: 'text', nullable: true }) notes!: string | null;
  @Column({ name: 'created_by_id', ...FOREIGN_KEY_COLUMN })
  createdById!: number;
  @Column({ name: 'approved_by_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  approvedById!: number | null;
  @Column({
    name: 'approved_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  approvedAt!: Date | null;
  /** E-mail ao cliente editado (texto simples). Nulo: vale o gerado pelo modelo. */
  @Column({ name: 'email_text', type: 'text', nullable: true })
  emailText!: string | null;
  /** Revisão das respostas em que o e-mail editado se baseia (aviso de desatualizado). */
  @Column({ name: 'email_source_revision', type: 'int', nullable: true })
  emailSourceRevision!: number | null;
  /** Controle de concorrência próprio da edição do e-mail. */
  @Column({ name: 'email_version', type: 'int', default: 0 })
  emailVersion!: number;
  @Column({
    name: 'email_updated_by_id',
    ...FOREIGN_KEY_COLUMN,
    nullable: true,
  })
  emailUpdatedById!: number | null;
  @Column({
    name: 'email_updated_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  emailUpdatedAt!: Date | null;
  /** Mensagem ao técnico editada (texto simples), com os mesmos controles do e-mail. */
  @Column({ name: 'guidance_text', type: 'text', nullable: true })
  guidanceText!: string | null;
  @Column({ name: 'guidance_source_revision', type: 'int', nullable: true })
  guidanceSourceRevision!: number | null;
  @Column({ name: 'guidance_version', type: 'int', default: 0 })
  guidanceVersion!: number;
  @Column({
    name: 'guidance_updated_by_id',
    ...FOREIGN_KEY_COLUMN,
    nullable: true,
  })
  guidanceUpdatedById!: number | null;
  @Column({
    name: 'guidance_updated_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  guidanceUpdatedAt!: Date | null;
  /** Mensagem do grupo editada (texto simples), com os mesmos controles. */
  @Column({ name: 'group_message_text', type: 'text', nullable: true })
  groupMessageText!: string | null;
  @Column({
    name: 'group_message_source_revision',
    type: 'int',
    nullable: true,
  })
  groupMessageSourceRevision!: number | null;
  @Column({ name: 'group_message_version', type: 'int', default: 0 })
  groupMessageVersion!: number;
  @Column({
    name: 'group_message_updated_by_id',
    ...FOREIGN_KEY_COLUMN,
    nullable: true,
  })
  groupMessageUpdatedById!: number | null;
  @Column({
    name: 'group_message_updated_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  groupMessageUpdatedAt!: Date | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
@Entity('preparation_answers')
@Index('uq_preparation_answer_question', ['preparationId', 'questionId'], {
  unique: true,
})
@Index('idx_preparation_answers_scope', ['organizationId', 'projectId'])
export class PreparationAnswerEntity extends OrganizationRecord {
  @Column({ name: 'project_id', ...FOREIGN_KEY_COLUMN }) projectId!: number;
  @Column({ name: 'preparation_id', ...FOREIGN_KEY_COLUMN })
  preparationId!: number;
  @Column({ name: 'question_id', type: 'varchar', length: 80 })
  questionId!: string;
  @Column({ type: 'varchar', length: 30 }) state!: AnswerState;
  @Column({ type: 'json', nullable: true }) value!: PreparationValue;
  @Column({ type: 'text', nullable: true }) notes!: string | null;
  @Column({
    name: 'responsible_user_id',
    ...FOREIGN_KEY_COLUMN,
    nullable: true,
  })
  responsibleUserId!: number | null;
  @Column({
    name: 'due_date',
    type: 'date',
    nullable: true,
    transformer: CIVIL_DATE_TRANSFORMER,
  })
  dueDate!: string | null;
  @Column({ name: 'answered_by_id', ...FOREIGN_KEY_COLUMN })
  answeredById!: number;
  @Column({
    name: 'answered_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  answeredAt!: Date | null;
  /** "Realizado" do sistema anterior: item tratado, independente da resposta. */
  @Column({ type: 'boolean', default: false }) realized!: boolean;
  @Column({
    name: 'realized_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  realizedAt!: Date | null;
  @Column({ name: 'realized_by_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  realizedById!: number | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
@Entity('preparation_audit_logs')
@Index('idx_preparation_audit_scope', [
  'organizationId',
  'projectId',
  'preparationId',
  'id',
])
export class PreparationAuditEntity extends OrganizationRecord {
  @Column({ name: 'project_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  projectId!: number | null;
  @Column({ name: 'preparation_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  preparationId!: number | null;
  @Column({ name: 'template_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  templateId!: number | null;
  @Column({ type: 'varchar', length: 60 }) operation!: string;
  @Column({ name: 'performed_by_id', ...FOREIGN_KEY_COLUMN })
  performedById!: number;
  @Column({ type: 'json' }) changes!: Record<string, unknown>;
}
export const PREPARATION_ENTITIES = [
  PreparationTemplateEntity,
  PreparationTemplateVersionEntity,
  ProjectPreparationEntity,
  PreparationAnswerEntity,
  PreparationAuditEntity,
];
