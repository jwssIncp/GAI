import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import {
  createTestApp,
  loginAsOrgAdmin,
  seedTestData,
} from '../test-app.helper';

interface ProjectResponseBody {
  id: number;
}

interface InventoryItemResponseBody {
  id: number;
}

interface PendingIssueResponseBody {
  id: number;
  status: string;
  type: string;
  title: string;
  resolved_by_id: number | null;
}

interface PendingIssueListResponseBody {
  items: PendingIssueResponseBody[];
  total_items: number;
}

describe('Inventory Pending Issues (e2e)', () => {
  let app: INestApplication;
  let orgAdminToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    orgAdminToken = await loginAsOrgAdmin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createProject(name: string): Promise<ProjectResponseBody> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ organization_id: 1, company_id: 1, name })
      .expect(201);
    return response.body as ProjectResponseBody;
  }

  it('creates, lists, resolves and generates pending issues', async () => {
    const project = await createProject('Pendencias patrimoniais');

    const inventoryResponse = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/inventory-items`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ description: 'Notebook fisico', old_plate: 'FIS-001' })
      .expect(201);
    const inventoryItem = inventoryResponse.body as InventoryItemResponseBody;

    const createIssueResponse = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/pending-issues`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({
        inventory_item_id: inventoryItem.id,
        type: 'manual_issue',
        title: 'Conferir etiqueta',
        severity: 'low',
      })
      .expect(201);
    const issue = createIssueResponse.body as PendingIssueResponseBody;
    expect(issue.status).toBe('open');

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/pending-issues/${issue.id}/resolve`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ resolution_notes: 'Etiqueta conferida' })
      .expect(200)
      .expect((response) => {
        const body = response.body as PendingIssueResponseBody;
        expect(body.status).toBe('resolved');
        expect(body.resolved_by_id).toEqual(expect.any(Number));
      });
    // O detalhe traz o nome de quem resolveu (sem exigir leitura de usuários).
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/pending-issues/${issue.id}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as PendingIssueResponseBody & {
          resolved_by_name: string | null;
          ignored_by_name: string | null;
        };
        expect(body.resolved_by_name).toEqual(expect.any(String));
        expect(body.ignored_by_name).toBeNull();
      });

    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet([
      {
        placa: 'CONT-001',
        descricao_01: 'Notebook contabil',
        localizacao: 'Sala 1',
        valor_aquisicao: '100.00',
      },
    ]);
    XLSX.utils.book_append_sheet(workbook, sheet, 'Base');
    const buffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/accounting-imports`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', buffer, 'base-contabil.xlsx')
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/pending-issues/generate`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(201)
      .expect((response) => {
        const body = response.body as { created: number; skipped: number };
        expect(typeof body.created).toBe('number');
      });

    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.id}/pending-issues?type=accounting_item_not_found`,
      )
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as PendingIssueListResponseBody;
        expect(body.total_items).toBeGreaterThanOrEqual(1);
        expect(body.items[0].type).toBe('accounting_item_not_found');
      });
  });

  it('registra furos de placa como pendência justificada, sem criar itens', async () => {
    const project = await createProject('Furos de placa');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    // Placas 100, 101, 105 e 110 aplicadas; ABC e o item desativado não contam.
    for (const plate of ['100', '101', '105', '110', 'ABC'])
      await request(server)
        .post(`/api/v1/projects/${project.id}/inventory-items`)
        .set(auth)
        .send({ description: `Bem ${plate}`, new_plate: plate })
        .expect(201);
    const inactive = (
      await request(server)
        .post(`/api/v1/projects/${project.id}/inventory-items`)
        .set(auth)
        .send({ description: 'Bem desativado', new_plate: '107' })
        .expect(201)
    ).body as InventoryItemResponseBody;
    await request(server)
      .post(
        `/api/v1/projects/${project.id}/inventory-items/${inactive.id}/deactivate`,
      )
      .set(auth)
      .expect(200);
    const itemsBefore = (
      await request(server)
        .get(`/api/v1/projects/${project.id}/inventory-items`)
        .set(auth)
        .expect(200)
    ).body as { total_items: number };

    const listGaps = async () =>
      (
        await request(server)
          .get(`/api/v1/projects/${project.id}/pending-issues?type=plate_gap`)
          .set(auth)
          .expect(200)
      ).body as PendingIssueListResponseBody;

    await request(server)
      .post(`/api/v1/projects/${project.id}/pending-issues/generate`)
      .set(auth)
      .expect(201);
    const gaps = await listGaps();
    expect(gaps.items.map((issue) => issue.title).sort()).toEqual([
      'Furo de placa: 102 a 104',
      'Furo de placa: 106 a 109',
    ]);
    // Nenhum item novo para "tapar" o furo.
    expect(
      (
        (
          await request(server)
            .get(`/api/v1/projects/${project.id}/inventory-items`)
            .set(auth)
            .expect(200)
        ).body as { total_items: number }
      ).total_items,
    ).toBe(itemsBefore.total_items);

    // Resolver exige a justificativa.
    const gap = gaps.items.find((issue) => issue.title.endsWith('102 a 104'))!;
    await request(server)
      .post(`/api/v1/projects/${project.id}/pending-issues/${gap.id}/resolve`)
      .set(auth)
      .send({})
      .expect(409);
    await request(server)
      .post(`/api/v1/projects/${project.id}/pending-issues/${gap.id}/resolve`)
      .set(auth)
      .send({ resolution_notes: 'Placas danificadas na aplicação' })
      .expect(200);

    // Gerar de novo não repete a faixa justificada nem a que continua aberta,
    // mesmo que o furo diminua (placa 103 aplicada depois).
    await request(server)
      .post(`/api/v1/projects/${project.id}/inventory-items`)
      .set(auth)
      .send({ description: 'Bem 103', new_plate: '103' })
      .expect(201);
    await request(server)
      .post(`/api/v1/projects/${project.id}/pending-issues/generate`)
      .set(auth)
      .expect(201);
    const after = await request(server)
      .get(`/api/v1/projects/${project.id}/pending-issues?type=plate_gap`)
      .set(auth)
      .expect(200);
    expect((after.body as PendingIssueListResponseBody).total_items).toBe(2);
  });
  it('a edição não resolve, ignora nem cancela, e não altera pendência encerrada', async () => {
    const project = await createProject('Edicao de pendencia');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/pending-issues`;
    const issue = (
      await request(server)
        .post(base)
        .set(auth)
        .send({ type: 'manual_issue', title: 'Conferir', severity: 'low' })
        .expect(201)
    ).body as PendingIssueResponseBody;
    for (const status of ['resolved', 'ignored', 'cancelled'])
      await request(server)
        .patch(`${base}/${issue.id}`)
        .set(auth)
        .send({ status })
        .expect(400);
    const inReview = (
      await request(server)
        .patch(`${base}/${issue.id}`)
        .set(auth)
        .send({ status: 'in_review' })
        .expect(200)
    ).body as PendingIssueResponseBody;
    expect(inReview.status).toBe('in_review');
    expect(inReview.title).toBe('Conferir');
    await request(server)
      .patch(`${base}/${issue.id}`)
      .set(auth)
      .send({ title: 'Velha', expected_updated_at: '2020-01-01T00:00:00.000Z' })
      .expect(409);
    await request(server)
      .post(`${base}/${issue.id}/resolve`)
      .set(auth)
      .send({ resolution_notes: 'Ok' })
      .expect(200);
    await request(server)
      .patch(`${base}/${issue.id}`)
      .set(auth)
      .send({ title: 'Outro' })
      .expect(409);
  });
});
