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
});
