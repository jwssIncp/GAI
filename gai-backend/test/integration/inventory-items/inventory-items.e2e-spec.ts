import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { InventoryItemAuditLogEntity } from '../../../src/modules/inventory-items/infrastructure/persistence/inventory-item-audit-log.entity';
import {
  createTestApp,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';

interface ProjectResponseBody {
  id: number;
  status: string;
}

interface InventoryItemResponseBody {
  id: number;
  organization_id: number;
  project_id: number;
  old_plate: string | null;
  new_plate: string | null;
  description: string | null;
  status: string;
  deleted_at: string | null;
}

interface InventoryItemListResponseBody {
  items: InventoryItemResponseBody[];
  page: number;
  page_size: number;
  total_items: number;
}

describe('Inventory Items (e2e)', () => {
  let app: INestApplication;
  let orgAdminToken: string;
  let orgUserToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    orgAdminToken = await loginAsOrgAdmin(app);
    orgUserToken = await loginAsOrgUser(app);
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

  it('creates, lists, updates, deactivates and reactivates an item inside a project', async () => {
    const project = await createProject('Inventario com itens');

    const createResponse = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/inventory-items`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({
        description: 'Notebook Dell',
        old_plate: ' abc-123 ',
        new_plate: 'gai 0001',
        used_value: '1200.50',
        metadata: { row: 10 },
      })
      .expect(201);

    const created = createResponse.body as unknown as InventoryItemResponseBody;
    expect(created.organization_id).toBe(1);
    expect(created.project_id).toBe(project.id);
    expect(created.old_plate).toBe('ABC123');
    expect(created.new_plate).toBe('GAI0001');
    expect(created.status).toBe('pending');

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/inventory-items?search=dell`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as InventoryItemListResponseBody;
        expect(body.items).toEqual(
          expect.arrayContaining([expect.objectContaining({ id: created.id })]),
        );
        expect(body.page).toBe(1);
        expect(body.page_size).toBe(20);
        expect(typeof body.total_items).toBe('number');
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${project.id}/inventory-items/${created.id}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ description: 'Notebook Dell Latitude', status: 'evaluated' })
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as InventoryItemResponseBody;
        expect(body.description).toBe('Notebook Dell Latitude');
        expect(body.status).toBe('evaluated');
      });

    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.id}/inventory-items/${created.id}/deactivate`,
      )
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as InventoryItemResponseBody;
        expect(body.status).toBe('inactive');
        expect(body.deleted_at).toEqual(expect.any(String));
      });

    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.id}/inventory-items/${created.id}/reactivate`,
      )
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as InventoryItemResponseBody;
        expect(body.status).toBe('pending');
        expect(body.deleted_at).toBeNull();
      });
  });

  it('allows an operational user with inventory item permissions', async () => {
    const project = await createProject('Inventario operador');

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/inventory-items`)
      .set('Authorization', `Bearer ${orgUserToken}`)
      .expect(200);
  });

  it('blocks item mutations when project is finished', async () => {
    const project = await createProject('Inventario finalizado');

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/activate`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/finish`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/inventory-items`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ description: 'Nao deve criar' })
      .expect(409);
  });

  it('edição parcial só registra o que mudou, apaga campo com null e recusa situação de desativação', async () => {
    const project = await createProject('Edicao parcial');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/inventory-items`;
    const item = (
      await request(server)
        .post(base)
        .set(auth)
        .send({
          description: 'Cadeira',
          new_plate: '500',
          brand: 'Acme',
          status: 'divergent',
        })
        .expect(201)
    ).body as InventoryItemResponseBody;

    // Só a descrição enviada: o resto do item fica como estava.
    const edited = (
      await request(server)
        .patch(`${base}/${item.id}`)
        .set(auth)
        .send({ description: 'Cadeira giratória' })
        .expect(200)
    ).body as InventoryItemResponseBody & { brand: string | null };
    expect(edited.status).toBe('divergent');
    expect(edited.new_plate).toBe('500');
    expect(edited.brand).toBe('Acme');
    const audits = await app
      .get(DataSource)
      .getRepository(InventoryItemAuditLogEntity)
      .find({
        where: { inventoryItemId: item.id, operation: 'update' } as never,
      });
    expect(audits).toHaveLength(1);
    expect(Object.keys(audits[0].changes as object)).toEqual(['description']);

    // Nada mudou: não grava auditoria nova.
    await request(server)
      .patch(`${base}/${item.id}`)
      .set(auth)
      .send({ description: 'Cadeira giratória' })
      .expect(200);
    expect(
      await app
        .get(DataSource)
        .getRepository(InventoryItemAuditLogEntity)
        .count({
          where: { inventoryItemId: item.id, operation: 'update' } as never,
        }),
    ).toBe(1);

    // null apaga o campo.
    const cleared = (
      await request(server)
        .patch(`${base}/${item.id}`)
        .set(auth)
        .send({ new_plate: null, brand: null })
        .expect(200)
    ).body as InventoryItemResponseBody & { brand: string | null };
    expect(cleared.new_plate).toBeNull();
    expect(cleared.brand).toBeNull();

    // Versão antiga (outra pessoa ou o app gravou depois): 409; a atual passa.
    await request(server)
      .patch(`${base}/${item.id}`)
      .set(auth)
      .send({ notes: 'x', expected_updated_at: '2020-01-01T00:00:00.000Z' })
      .expect(409);
    await request(server)
      .patch(`${base}/${item.id}`)
      .set(auth)
      .send({
        notes: 'x',
        expected_updated_at: (cleared as unknown as { updated_at: string })
          .updated_at,
      })
      .expect(200);

    // Desativar e "removido" não passam pela edição.
    for (const status of ['inactive', 'removed'])
      await request(server)
        .patch(`${base}/${item.id}`)
        .set(auth)
        .send({ status })
        .expect(400);
    await request(server)
      .post(base)
      .set(auth)
      .send({ description: 'X', status: 'inactive' })
      .expect(400);

    // Item desativado não é editado.
    await request(server)
      .post(`${base}/${item.id}/deactivate`)
      .set(auth)
      .expect(200);
    await request(server)
      .patch(`${base}/${item.id}`)
      .set(auth)
      .send({ description: 'Outra' })
      .expect(409);
  });

  it('placa antiga 2: grava, filtra pela placa antiga e entra na busca', async () => {
    const project = await createProject('Placa antiga 2');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/inventory-items`;
    const created = (
      await request(server)
        .post(base)
        .set(auth)
        .send({
          description: 'Arquivo',
          old_plate: 'a-1',
          old_plate_2: 'b 2',
          unit_text: 'Filial Norte',
        })
        .expect(201)
    ).body as { id: number; old_plate_2: string | null };
    expect(created.old_plate_2).toBe('B2');
    const byOld = (
      await request(server).get(`${base}?old_plate=b2`).set(auth).expect(200)
    ).body as InventoryItemListResponseBody;
    expect(byOld.items.map((i) => i.id)).toEqual([created.id]);
    const bySearch = (
      await request(server).get(`${base}?search=norte`).set(auth).expect(200)
    ).body as InventoryItemListResponseBody;
    expect(bySearch.items.map((i) => i.id)).toEqual([created.id]);
    const updated = (
      await request(server)
        .patch(`${base}/${created.id}`)
        .set(auth)
        .send({ old_plate_2: null })
        .expect(200)
    ).body as { old_plate_2: string | null };
    expect(updated.old_plate_2).toBeNull();
  });

  it('pendências de placa na web: furos, repetidas (antigas juntas) e última placa por técnico', async () => {
    const project = await createProject('Pendencias de placa web');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/inventory-items`;
    for (const body of [
      { description: 'A', new_plate: '10', old_plate: 'X1' },
      { description: 'B', new_plate: '11', old_plate_2: 'X1' },
      { description: 'C', new_plate: '11' },
      { description: 'D', new_plate: '15' },
    ])
      await request(server).post(base).set(auth).send(body).expect(201);
    const report = (
      await request(server).get(`${base}/plate-report`).set(auth).expect(200)
    ).body as {
      totals: { items: number };
      missing_new_plates: { count: number; ranges: string[] };
      duplicated_new_plates: { plate: string; items: unknown[] }[];
      duplicated_old_plates: { plate: string; items: unknown[] }[];
      last_new_plate_by_technician: {
        new_plate: string;
        technician: { name: string | null } | null;
      }[];
    };
    expect(report.totals.items).toBe(4);
    expect(report.missing_new_plates).toMatchObject({
      count: 3,
      ranges: ['12-14'],
    });
    expect(report.duplicated_new_plates).toEqual([
      expect.objectContaining({ plate: '11' }),
    ]);
    expect(report.duplicated_old_plates).toEqual([
      expect.objectContaining({ plate: 'X1' }),
    ]);
    expect(report.last_new_plate_by_technician).toHaveLength(1);
    expect(report.last_new_plate_by_technician[0].new_plate).toBe('15');
    await request(server)
      .get(`${base}/plate-report?from=20&to=10`)
      .set(auth)
      .expect(400);
    await request(server).get(`${base}/plate-report`).expect(401);
  });

  it('histórico de alterações do item: quem mudou, o quê e quando', async () => {
    const project = await createProject('Historico do item');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/inventory-items`;
    const item = (
      await request(server)
        .post(base)
        .set(auth)
        .send({ description: 'Mesa' })
        .expect(201)
    ).body as { id: number };
    await request(server)
      .patch(`${base}/${item.id}`)
      .set(auth)
      .send({ description: 'Mesa grande' })
      .expect(200);
    const history = (
      await request(server)
        .get(`${base}/${item.id}/history`)
        .set(auth)
        .expect(200)
    ).body as {
      items: {
        operation: string;
        changes: Record<string, { before: unknown; after: unknown }>;
        performed_by_name: string | null;
      }[];
      total_items: number;
    };
    expect(history.total_items).toBe(2);
    expect(history.items[0].operation).toBe('update');
    expect(history.items[0].changes.description).toEqual({
      before: 'Mesa',
      after: 'Mesa grande',
    });
    expect(history.items[0].performed_by_name).toEqual(expect.any(String));
    await request(server).get(`${base}/${item.id}/history`).expect(401);
    await request(server)
      .get(`/api/v1/projects/${project.id}/inventory-items/999999/history`)
      .set(auth)
      .expect(404);
  });

  it('lista avisa descrição fora do catálogo só quando a organização tem catálogo', async () => {
    const project = await createProject('Catalogo na lista');
    const server = app.getHttpServer();
    const auth = { Authorization: `Bearer ${orgAdminToken}` };
    const base = `/api/v1/projects/${project.id}/inventory-items`;
    await request(server)
      .post(base)
      .set(auth)
      .send({ description: 'cadeira  GIRATORIA' })
      .expect(201);
    await request(server)
      .post(base)
      .set(auth)
      .send({ description: 'Mesa' })
      .expect(201);
    const list = async () =>
      (
        (await request(server).get(base).set(auth).expect(200)).body as {
          items: { description: string; in_catalog?: boolean | null }[];
        }
      ).items;
    const before = await list();
    // Sem catálogo na organização: nenhum aviso.
    expect(before.every((i) => i.in_catalog === undefined)).toBe(true);

    await request(server)
      .post('/api/v1/catalog-assets')
      .set(auth)
      .send({ organization_id: 1, description: 'Cadeira giratória' })
      .expect(201);
    const after = await list();
    expect(
      after.find((i) => i.description === 'cadeira  GIRATORIA')?.in_catalog,
    ).toBe(true);
    expect(after.find((i) => i.description === 'Mesa')?.in_catalog).toBe(false);
  });
});
