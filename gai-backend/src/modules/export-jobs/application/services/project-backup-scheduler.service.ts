import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { DataSource, In, IsNull, MoreThan } from 'typeorm';
import { ProjectStatus } from '../../../projects/domain/enums/project-status.enum';
import { ProjectEntity } from '../../../projects/infrastructure/persistence/project.entity';
import { ExportJobAuditOperation } from '../../domain/enums/export-job-audit-operation.enum';
import { ExportJobStatus } from '../../domain/enums/export-job-status.enum';
import { ExportJobType } from '../../domain/enums/export-job-type.enum';
import { ExportJobAuditLogEntity } from '../../infrastructure/persistence/export-job-audit-log.entity';
import { ExportJobEntity } from '../../infrastructure/persistence/export-job.entity';
import { ExportJobProcessorService } from './export-job-processor.service';

const BACKUP_TIMEZONE = 'America/Sao_Paulo';
/** Projetos que recebem o backup diário (encerrados, cancelados e arquivados já não mudam). */
const BACKED_UP_STATUSES = [
  ProjectStatus.DRAFT,
  ProjectStatus.ACTIVE,
  ProjectStatus.PAUSED,
];
/** Janela para não repetir o backup do mesmo projeto no mesmo dia. */
const SAME_DAY_WINDOW_MS = 20 * 60 * 60 * 1000;

/**
 * Backup diário dos projetos (rotina "app:gai-backup-projects" do sistema
 * antigo). Uma vez por dia, a partir de PROJECT_BACKUP_HOUR (horário de
 * Brasília), cria a exportação "backup do projeto" (todas as abas) de cada
 * projeto em rascunho, ativo ou pausado, solicitada pelo sistema (sem usuário). O arquivo
 * aparece em Exportações e expira em PROJECT_BACKUP_RETENTION_DAYS.
 * Desligado com PROJECT_BACKUP_DAILY=false e sempre nos testes.
 */
@Injectable()
export class ProjectBackupSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly processor: ExportJobProcessorService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ProjectBackupSchedulerService.name);
  }

  onModuleInit(): void {
    if (!this.enabled()) return;
    this.timer = setInterval(
      () => void this.runDaily().catch((error: unknown) => this.fail(error)),
      15 * 60 * 1000,
    );
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Cria os backups do dia que faltam. Devolve quantos foram pedidos. */
  async runDaily(now = new Date()): Promise<number> {
    if (this.running || this.hourInBrasilia(now) < this.startHour()) return 0;
    this.running = true;
    try {
      const projects = await this.dataSource.getRepository(ProjectEntity).find({
        where: { status: In(BACKED_UP_STATUSES) },
        select: { id: true, organizationId: true },
        order: { id: 'ASC' },
      });
      const created: number[] = [];
      for (const project of projects) {
        const jobId = await this.requestBackup(project, now);
        if (jobId) created.push(jobId);
      }
      // Processa só depois de pedir todos (uma transação por vez).
      for (const jobId of created) this.processor.enqueue(jobId);
      if (created.length)
        this.logger.info({
          operation: 'DAILY_PROJECT_BACKUP',
          created: created.length,
        });
      return created.length;
    } finally {
      this.running = false;
    }
  }

  private requestBackup(
    project: Pick<ProjectEntity, 'id' | 'organizationId'>,
    now: Date,
  ): Promise<number | null> {
    return this.dataSource.transaction(async (manager) => {
      // Trava o projeto (MySQL) para duas instâncias da API não pedirem o
      // mesmo backup ao mesmo tempo.
      await manager.getRepository(ProjectEntity).findOne({
        where: { id: project.id },
        ...(manager.connection.options.type === 'mysql'
          ? { lock: { mode: 'pessimistic_write' as const } }
          : {}),
      });
      const jobs = manager.getRepository(ExportJobEntity);
      const already = await jobs.exists({
        where: {
          projectId: project.id,
          type: ExportJobType.PROJECT_BACKUP_XLSX,
          requestedById: IsNull(),
          requestedAt: MoreThan(new Date(now.getTime() - SAME_DAY_WINDOW_MS)),
        },
        withDeleted: true,
      });
      if (already) return null;
      const job = await jobs.save(
        jobs.create({
          organizationId: project.organizationId,
          projectId: project.id,
          type: ExportJobType.PROJECT_BACKUP_XLSX,
          status: ExportJobStatus.PENDING,
          fileName: null,
          mimeType: null,
          sizeBytes: null,
          fileContent: null,
          checksum: null,
          requestedById: null,
          retryOfId: null,
          attemptCount: 1,
          requestedAt: now,
          startedAt: null,
          finishedAt: null,
          expiresAt: null,
          errorCode: null,
          errorMessage: null,
          deletedAt: null,
        }),
      );
      await manager.getRepository(ExportJobAuditLogEntity).save({
        exportJobId: job.id,
        organizationId: job.organizationId,
        projectId: job.projectId,
        operation: ExportJobAuditOperation.REQUEST,
        performedBy: null,
        changes: {
          type: { before: null, after: job.type },
          status: { before: null, after: job.status },
          scheduled: { before: null, after: 'daily_project_backup' },
        },
      });
      return Number(job.id);
    });
  }

  private enabled(): boolean {
    return (
      process.env.NODE_ENV !== 'test' &&
      process.env.PROJECT_BACKUP_DAILY !== 'false'
    );
  }

  private startHour(): number {
    const hour = Number(process.env.PROJECT_BACKUP_HOUR ?? 2);
    return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 2;
  }

  private hourInBrasilia(now: Date): number {
    return Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: BACKUP_TIMEZONE,
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(now),
    );
  }

  private fail(error: unknown): void {
    this.logger.error({
      operation: 'DAILY_PROJECT_BACKUP',
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
