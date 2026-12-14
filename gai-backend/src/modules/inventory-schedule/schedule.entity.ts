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
import type { ScheduleStatus } from './schedule.policy';

abstract class OrganizationRow {
  @PrimaryGeneratedColumn(PRIMARY_KEY_COLUMN) id!: number;
  @Column({ name: 'organization_id', ...FOREIGN_KEY_COLUMN })
  organizationId!: number;
  @Column({ name: 'project_id', ...FOREIGN_KEY_COLUMN }) projectId!: number;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

/** Cronograma do Inventário: um por projeto. */
@Entity('inventory_schedules')
@Index('uq_inventory_schedule_project', ['organizationId', 'projectId'], {
  unique: true,
})
export class InventorySchedule extends OrganizationRow {
  /** Próximo Código Investor: fixo por linha e nunca reaproveitado. */
  @Column({ name: 'next_code', type: 'int', default: 1 }) nextCode!: number;
  /** Revisão da lista (incluir, remover, reordenar, restaurar). */
  @Column({ type: 'int', default: 1 }) revision!: number;
  /** Unidades do kick-off já sugeridas: não voltam depois de removidas. */
  @Column({ name: 'suggested_unit_ids', type: 'json' })
  suggestedUnitIds!: number[];
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('inventory_schedule_rows')
@Index('uq_inventory_schedule_row_code', ['scheduleId', 'code'], {
  unique: true,
})
@Index('idx_inventory_schedule_rows_scope', [
  'organizationId',
  'projectId',
  'scheduleId',
  'position',
])
export class InventoryScheduleRow extends OrganizationRow {
  @Column({ name: 'schedule_id', ...FOREIGN_KEY_COLUMN }) scheduleId!: number;
  /** Código Investor. */
  @Column({ type: 'int' }) code!: number;
  @Column({ type: 'int' }) position!: number;
  @Column({ name: 'client_code', type: 'varchar', length: 100, nullable: true })
  clientCode!: string | null;
  @Column({ type: 'varchar', length: 200, nullable: true })
  company!: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true })
  address!: string | null;
  @Column({ type: 'varchar', length: 2, nullable: true }) state!: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true })
  city!: string | null;
  @Column({ name: 'expected_quantity', type: 'int', nullable: true })
  expectedQuantity!: number | null;
  @Column({ name: 'found_quantity', type: 'int', nullable: true })
  foundQuantity!: number | null;
  @Column({
    name: 'start_date',
    type: 'date',
    nullable: true,
    transformer: CIVIL_DATE_TRANSFORMER,
  })
  startDate!: string | null;
  @Column({
    name: 'end_date',
    type: 'date',
    nullable: true,
    transformer: CIVIL_DATE_TRANSFORMER,
  })
  endDate!: string | null;
  @Column({ type: 'varchar', length: 200, nullable: true })
  contact!: string | null;
  @Column({ type: 'varchar', length: 60, nullable: true }) phone!:
    | string
    | null;
  @Column({ type: 'varchar', length: 200, nullable: true })
  technician!: string | null;
  @Column({ type: 'varchar', length: 20, default: 'waiting' })
  status!: ScheduleStatus;
  /** Unidade do kick-off que originou a linha, quando houver. */
  @Column({ name: 'source_unit_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  sourceUnitId!: number | null;
  @Column({ type: 'int', default: 1 }) revision!: number;
  @Column({ name: 'updated_by_id', ...FOREIGN_KEY_COLUMN, nullable: true })
  updatedById!: number | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('inventory_schedule_audit_logs')
@Index('idx_inventory_schedule_audit_scope', [
  'organizationId',
  'projectId',
  'scheduleId',
])
export class InventoryScheduleAudit extends OrganizationRow {
  @Column({ name: 'schedule_id', ...FOREIGN_KEY_COLUMN }) scheduleId!: number;
  /** Código Investor da linha afetada, quando a ação é de uma linha só. */
  @Column({ name: 'row_code', type: 'int', nullable: true })
  rowCode!: number | null;
  @Column({ name: 'performed_by_id', ...FOREIGN_KEY_COLUMN })
  performedById!: number;
  @Column({ type: 'varchar', length: 40 }) operation!: string;
  @Column({ type: 'json' }) changes!: object;
}

export const INVENTORY_SCHEDULE_ENTITIES = [
  InventorySchedule,
  InventoryScheduleRow,
  InventoryScheduleAudit,
];
