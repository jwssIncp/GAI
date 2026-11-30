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

interface AccountingImportBatchResponseBody {
  id: number;
  status: string;
  total_rows: number;
  success_rows: number;
  failed_rows: number;
}

interface AccountingItemListResponseBody {
  items: Array<{
    id: number;
    plate: string | null;
    description: string | null;
    acquisition_value: string | null;
  }>;
  total_items: number;
}

describe('Inventory Accounting Items (e2e)', () => {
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

  it('imports XLSX accounting items and lists normalized rows', async () => {
    const project = await createProject('Base contabil importada');
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet([
      {
        placa: ' abc-123 ',
        descricao_01: ' Notebook Dell ',
        descricao_conta_contabil: ' Equipamentos ',
        localizacao: ' Sala 1 ',
        data_aquisicao: '2024-01-15',
        valor_aquisicao: '1234.50',
        cod_base: 'BASE-1',
        status: 'pending',
        codigo_investor: 'INV-1',
      },
    ]);
    XLSX.utils.book_append_sheet(workbook, sheet, 'Base');
    const buffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;

    const importResponse = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/accounting-imports`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', buffer, 'base-contabil.xlsx')
      .expect(201);

    const batch = importResponse.body as AccountingImportBatchResponseBody;
    expect(batch.status).toBe('finished');
    expect(batch.total_rows).toBe(1);
    expect(batch.success_rows).toBe(1);
    expect(batch.failed_rows).toBe(0);

    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.id}/inventory-accounting-items?plate=abc-123`,
      )
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as AccountingItemListResponseBody;
        expect(body.total_items).toBe(1);
        expect(body.items[0]).toEqual(
          expect.objectContaining({
            plate: 'ABC123',
            description: 'Notebook Dell',
            acquisition_value: '1234.50',
          }),
        );
      });
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/inventory-accounting-items`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    const id = (list.body as AccountingItemListResponseBody).items[0].id;
    const itemUrl = `/api/v1/projects/${project.id}/inventory-accounting-items/${id}`;
    for (const acquisition_date of ['2026-02-30', '0999-01-01', '']) {
      await request(app.getHttpServer())
        .patch(itemUrl)
        .set('Authorization', `Bearer ${orgAdminToken}`)
        .send({ acquisition_date })
        .expect(400);
      await request(app.getHttpServer())
        .get(itemUrl)
        .set('Authorization', `Bearer ${orgAdminToken}`)
        .expect(200)
        .expect((response) =>
          expect(response.body.acquisition_date).toBe('2024-01-15'),
        );
    }
    const invalidWorkbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      invalidWorkbook,
      XLSX.utils.json_to_sheet(
        ['2026-02-30', '0999-01-01', '2026-13-01'].map(
          (data_aquisicao, index) => ({
            placa: `INVALID${index}`,
            data_aquisicao,
          }),
        ),
      ),
      'Invalid dates',
    );
    const invalidBuffer = XLSX.write(invalidWorkbook, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/accounting-imports`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', invalidBuffer, 'invalid-dates.xlsx')
      .expect(201)
      .expect((response) => {
        expect(response.body.success_rows).toBe(0);
        expect(response.body.failed_rows).toBe(3);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/inventory-accounting-items`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => expect(response.body.total_items).toBe(1));
  });

  it('recusa XLSX grande demais ou corrompido com mensagem em português', async () => {
    const project = await createProject('Upload contabil invalido');
    const url = `/api/v1/projects/${project.id}/accounting-imports`;
    const tooBig = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', Buffer.alloc(21 * 1024 * 1024, 1), 'grande.xlsx')
      .expect(413);
    expect((tooBig.body as { message: string }).message).toBe(
      'O arquivo é maior que o limite permitido.',
    );
    await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', Buffer.from('PKcorrompido', 'binary'), 'ruim.xlsx')
      .expect(400);
  });

  it('reimportação mantém a situação, pula bem desativado e não aceita conciliado/inativo da planilha', async () => {
    const project = await createProject('Reimportacao contabil');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}`;
    const upload = async (rows: Record<string, string>[]) => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Base');
      return (
        await request(server)
          .post(`${base}/accounting-imports`)
          .set(auth)
          .attach(
            'file',
            XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
            'base.xlsx',
          )
          .expect(201)
      ).body as AccountingImportBatchResponseBody;
    };
    const find = async (plate: string) =>
      (
        (
          await request(server)
            .get(`${base}/inventory-accounting-items?plate=${plate}`)
            .set(auth)
            .expect(200)
        ).body as {
          items: Array<{
            id: number;
            status: string;
            description: string | null;
            updated_at: string;
          }>;
        }
      ).items[0];

    const first = await upload([
      { placa: 'R1', descricao_01: 'Cadeira', status: 'ignored' },
      { placa: 'R2', descricao_01: 'Mesa' },
      { placa: 'R3', descricao_01: 'Armario', status: 'matched' },
      { placa: 'R4', descricao_01: 'Estante', status: 'inactive' },
    ]);
    expect(first.success_rows).toBe(2);
    expect(first.failed_rows).toBe(2);
    expect((await find('R1')).status).toBe('ignored');
    expect((await find('R2')).status).toBe('pending');

    const r2 = await find('R2');
    await request(server)
      .post(`${base}/inventory-accounting-items/${r2.id}/deactivate`)
      .set(auth)
      .expect(200);

    const again = await upload([
      { placa: 'R1', descricao_01: 'Cadeira azul' },
      { placa: 'R2', descricao_01: 'Mesa nova' },
    ]);
    expect(again.success_rows).toBe(1);
    expect(again.failed_rows).toBe(1);
    const r1 = await find('R1');
    expect(r1.status).toBe('ignored');
    expect(r1.description).toBe('Cadeira azul');

    // E5: edição com versão antiga é recusada.
    await request(server)
      .patch(`${base}/inventory-accounting-items/${r1.id}`)
      .set(auth)
      .send({
        description: 'Cadeira',
        expected_updated_at: '2020-01-01T00:00:00.000Z',
      })
      .expect(409);
    await request(server)
      .patch(`${base}/inventory-accounting-items/${r1.id}`)
      .set(auth)
      .send({ description: 'Cadeira', expected_updated_at: r1.updated_at })
      .expect(200);
  });

  it('baixa o modelo de planilha que a própria importação aceita', async () => {
    const project = await createProject('Modelo contabil');
    const response = await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/accounting-imports/template`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(response.headers['content-type']).toContain('spreadsheetml');
    const imported = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/accounting-imports`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .attach('file', response.body as Buffer, 'modelo.xlsx')
      .expect(201);
    expect(
      (imported.body as AccountingImportBatchResponseBody).success_rows,
    ).toBe(1);
    const items = (
      await request(app.getHttpServer())
        .get(
          `/api/v1/projects/${project.id}/inventory-accounting-items?plate=000123`,
        )
        .set('Authorization', `Bearer ${orgAdminToken}`)
        .expect(200)
    ).body as AccountingItemListResponseBody;
    expect(items.items[0]).toMatchObject({
      description: 'Cadeira giratória',
      acquisition_value: expect.stringMatching(/^1250/),
    });
  });

  it('vínculo manual 1 para 1 com item inventariado, com auditoria e desfazer', async () => {
    const project = await createProject('Vinculo manual');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}`;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { placa: 'C1', descricao_01: 'Mesa' },
        { placa: 'C2', descricao_01: 'Cadeira' },
      ]),
      'Base',
    );
    await request(server)
      .post(`${base}/accounting-imports`)
      .set(auth)
      .attach(
        'file',
        XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
        'base.xlsx',
      )
      .expect(201);
    const accounting = (
      (
        await request(server)
          .get(`${base}/inventory-accounting-items`)
          .set(auth)
          .expect(200)
      ).body as { items: { id: number; plate: string }[] }
    ).items;
    const c1 = accounting.find((i) => i.plate === 'C1')!.id;
    const c2 = accounting.find((i) => i.plate === 'C2')!.id;
    const physical = (
      await request(server)
        .post(`${base}/inventory-items`)
        .set(auth)
        .send({
          description: 'Mesa nova',
          new_plate: '9001',
          location_text: 'Sala 2',
        })
        .expect(201)
    ).body as { id: number };
    const noPlate = (
      await request(server)
        .post(`${base}/inventory-items`)
        .set(auth)
        .send({ description: 'Sem placa' })
        .expect(201)
    ).body as { id: number };

    const linked = (
      await request(server)
        .post(`${base}/inventory-accounting-items/${c1}/link`)
        .set(auth)
        .send({ inventory_item_id: physical.id })
        .expect(200)
    ).body as {
      new_inventory_plate: string;
      inventory_description: string;
      inventory_location: string;
    };
    expect(linked).toMatchObject({
      new_inventory_plate: '9001',
      inventory_description: 'Mesa nova',
      inventory_location: 'Sala 2',
    });
    // 1 para 1: o mesmo item físico não vai para outro bem contábil.
    const taken = await request(server)
      .post(`${base}/inventory-accounting-items/${c2}/link`)
      .set(auth)
      .send({ inventory_item_id: physical.id })
      .expect(409);
    expect((taken.body as { code: string }).code).toBe(
      'INVENTORY_ITEM_ALREADY_LINKED',
    );
    await request(server)
      .post(`${base}/inventory-accounting-items/${c2}/link`)
      .set(auth)
      .send({ inventory_item_id: noPlate.id })
      .expect(409);
    await request(server)
      .post(`${base}/inventory-accounting-items/${c2}/link`)
      .set(auth)
      .send({ inventory_item_id: 999999 })
      .expect(404);

    const unlinked = (
      await request(server)
        .post(`${base}/inventory-accounting-items/${c1}/unlink`)
        .set(auth)
        .expect(200)
    ).body as { new_inventory_plate: string | null };
    expect(unlinked.new_inventory_plate).toBeNull();
    await request(server)
      .post(`${base}/inventory-accounting-items/${c2}/link`)
      .set(auth)
      .send({ inventory_item_id: physical.id })
      .expect(200);
  });
});
