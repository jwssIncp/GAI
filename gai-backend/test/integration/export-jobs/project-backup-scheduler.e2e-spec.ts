import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, IsNull } from 'typeorm';
import { ProjectBackupSchedulerService } from '../../../src/modules/export-jobs/application/services/project-backup-scheduler.service';
import { ExportJobStatus } from '../../../src/modules/export-jobs/domain/enums/export-job-status.enum';
import { ExportJobType } from '../../../src/modules/export-jobs/domain/enums/export-job-type.enum';
import { ExportJobEntity } from '../../../src/modules/export-jobs/infrastructure/persistence/export-job.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
import { ProjectStatus } from '../../../src/modules/projects/domain/enums/project-status.enum';
import {
  createTestApp,
  loginAsOrgAdmin,
  seedTestData,
} from '../test-app.helper';

describe('Backup diário dos projetos (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    token = await loginAsOrgAdmin(app);
  });
  afterAll(async () => app.close());

  it('pede um backup por projeto por dia, como sistema, só a partir da hora configurada', async () => {
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${token}` };
    const project = (
      await request(server)
        .post('/api/v1/projects')
        .set(auth)
        .send({ organization_id: 1, company_id: 1, name: 'Backup diario' })
        .expect(201)
    ).body as { id: number };
    const finished = (
      await request(server)
        .post('/api/v1/projects')
        .set(auth)
        .send({ organization_id: 1, company_id: 1, name: 'Backup encerrado' })
        .expect(201)
    ).body as { id: number };
    const ds = app.get(DataSource);
    await ds
      .getRepository(ProjectEntity)
      .update({ id: finished.id }, { status: ProjectStatus.FINISHED });
    await request(server)
      .post(`/api/v1/projects/${project.id}/inventory-items`)
      .set(auth)
      .send({ description: 'Item do backup', new_plate: '1' })
      .expect(201);

    const scheduler = app.get(ProjectBackupSchedulerService);
    // 01:00 em Brasília (04:00 UTC): antes da hora padrão (02:00), nada é pedido.
    expect(await scheduler.runDaily(new Date('2026-11-30T04:00:00.000Z'))).toBe(
      0,
    );
    const noon = new Date('2026-11-30T15:00:00.000Z');
    expect(await scheduler.runDaily(noon)).toBeGreaterThanOrEqual(1);

    const jobs = ds.getRepository(ExportJobEntity);
    const backups = () =>
      jobs.find({
        where: {
          projectId: project.id,
          type: ExportJobType.PROJECT_BACKUP_XLSX,
          requestedById: IsNull(),
        },
      });
    expect(await backups()).toHaveLength(1);
    expect(
      await jobs.count({
        where: {
          projectId: finished.id,
          type: ExportJobType.PROJECT_BACKUP_XLSX,
        },
      }),
    ).toBe(0);

    // O processador gera o arquivo; a retenção do backup diário é de 30 dias.
    let job = (await backups())[0];
    for (let i = 0; i < 50 && job.status !== ExportJobStatus.FINISHED; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      job = (await backups())[0];
    }
    expect(job.status).toBe(ExportJobStatus.FINISHED);
    const days =
      (job.expiresAt!.getTime() - job.finishedAt!.getTime()) /
      (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(30);

    // Mesmo dia: não repete.
    expect(await scheduler.runDaily(new Date('2026-11-30T20:00:00.000Z'))).toBe(
      0,
    );
    expect(await backups()).toHaveLength(1);

    // No dia seguinte, novo backup.
    expect(
      await scheduler.runDaily(new Date('2026-12-01T15:00:00.000Z')),
    ).toBeGreaterThanOrEqual(1);
    expect(await backups()).toHaveLength(2);
  });
});
