import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { fixturePasswords } from '../../fixtures/passwords';
import { UserStatus } from '../../../src/modules/auth/domain/enums/user.enums';
import { UserEntity } from '../../../src/modules/auth/infrastructure/persistence/user.entity';
import { InventoryItemStatus } from '../../../src/modules/inventory-items/domain/enums/inventory-item-status.enum';
import { InventoryItemEntity } from '../../../src/modules/inventory-items/infrastructure/persistence/inventory-item.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
import { ProjectStatus } from '../../../src/modules/projects/domain/enums/project-status.enum';
import { RoleType } from '../../../src/modules/users/domain/enums/role-type.enum';
import { PermissionEntity } from '../../../src/modules/users/infrastructure/persistence/permission.entity';
import { RolePermissionEntity } from '../../../src/modules/users/infrastructure/persistence/role-permission.entity';
import { RoleEntity } from '../../../src/modules/users/infrastructure/persistence/role.entity';
import { UserRoleAssignmentEntity } from '../../../src/modules/users/infrastructure/persistence/user-role-assignment.entity';
import {
  createTestApp,
  loginAsOrgAdmin,
  seedTestData,
} from '../test-app.helper';

interface Item {
  project_id: number;
  project_name: string;
  contract_items: number | null;
  inventoried_items: number;
  found_pct: string | null;
  services: string[] | null;
  situation: string;
}
interface Overview {
  items: Item[];
  total: number;
  open: number;
}

describe('Lista da aba Inventário (e2e)', () => {
  let app: INestApplication, ds: DataSource, admin: string;
  let seq = 0;
  const api = () => request(app.getHttpServer());
  const overview = async (query: Record<string, string> = {}, token = admin) =>
    (
      await api()
        .get('/api/v1/inventory-overview')
        .query({ page_size: '100', ...query })
        .set('Authorization', 'Bearer ' + token)
        .expect(200)
    ).body as Overview;
  const createProject = async (name: string, contract: object) =>
    (
      (
        await api()
          .post('/api/v1/projects/with-contract')
          .set('Authorization', 'Bearer ' + admin)
          .send({
            project: { company_id: 1, name, start_date: '2026-01-01' },
            contract: {
              contracted_on: '2026-01-10',
              original_value: '10000.00',
              services: ['Inventário', 'CPC 27'],
              segment: 'Saúde',
              state: 'SP',
              ...contract,
            },
          })
          .expect(201)
      ).body as { project: { id: number } }
    ).project.id;
  const items = async (
    projectId: number,
    n: number,
    status = InventoryItemStatus.EVALUATED,
  ) => {
    const repo = ds.getRepository(InventoryItemEntity);
    for (let i = 0; i < n; i++)
      await repo.save(repo.create({ organizationId: 1, projectId, status }));
  };
  const limitedUser = async (keys: string[]) => {
    const users = ds.getRepository(UserEntity),
      roles = ds.getRepository(RoleEntity);
    const base = await users.findOneByOrFail({ login: 'org.admin' });
    const login = `inventory.overview.limited.${++seq}`;
    const user = await users.save(
      users.create({
        login,
        email: `${login}@gai.local`,
        organizationId: 1,
        passwordHash: base.passwordHash,
        passwordChangedAt: new Date(),
        status: UserStatus.ACTIVE,
      }),
    );
    const role = await roles.save(
      roles.create({
        name: `Inventário limitado ${seq}`,
        type: RoleType.ORGANIZATION,
        organizationId: 1,
        isActive: true,
      }),
    );
    for (const key of keys) {
      const permission = await ds
        .getRepository(PermissionEntity)
        .findOneByOrFail({ key });
      await ds
        .getRepository(RolePermissionEntity)
        .save({ roleId: role.id, permissionId: permission.id });
    }
    await ds.getRepository(UserRoleAssignmentEntity).save({
      userId: user.id,
      roleId: role.id,
      isActive: true,
      assignedAt: new Date(),
    });
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ identifier: login, password: fixturePasswords.admin })
      .expect(200);
    return (res.body as { access_token: string }).access_token;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    ds = app.get(DataSource);
    admin = await loginAsOrgAdmin(app);
  });
  afterAll(async () => {
    await app?.close();
  });

  it('itens do contrato, inventariados, % encontrado, escopo e cor pela situação', async () => {
    const started = await createProject('SINTETICO Inv andamento ' + ++seq, {
      estimated_assets: 40,
      contracted_on: '2026-02-01',
    });
    await items(started, 3);
    await items(started, 2, InventoryItemStatus.NOT_FOUND);
    const waiting = await createProject('SINTETICO Inv iniciar ' + ++seq, {
      estimated_assets: 10,
    });
    const done = await createProject('SINTETICO Inv concluido ' + ++seq, {});
    await ds.getRepository(ProjectEntity).update(done, {
      status: ProjectStatus.FINISHED,
      finishedAt: new Date('2026-05-01'),
    });
    const body = await overview({ search: 'sintetico inv' });
    const byId = new Map(body.items.map((item) => [item.project_id, item]));
    expect(byId.get(started)).toMatchObject({
      contract_items: 40,
      inventoried_items: 3,
      found_pct: '7.5',
      services: expect.arrayContaining(['Inventário', 'CPC 27']) as string[],
      situation: 'in_progress',
    });
    // Sem itens e sem check list de campo 100%: "Iniciar campo".
    expect(byId.get(waiting)).toMatchObject({
      inventoried_items: 0,
      found_pct: null,
      situation: 'start_field',
    });
    expect(byId.get(done)?.situation).toBe('finished');
    // Ordem: em andamento, iniciar campo, ..., encerrados no fim.
    const order = body.items.map((item) => item.project_id);
    expect(order.indexOf(started)).toBeLessThan(order.indexOf(waiting));
    expect(order.indexOf(waiting)).toBeLessThan(order.indexOf(done));
    expect(body.open).toBe(body.total - 1);
    // Somente em aberto tira os encerrados; a busca ignora acento e caixa.
    const open = await overview({ search: 'SINTÉTICO INV', open_only: 'true' });
    expect(open.items.map((item) => item.project_id)).not.toContain(done);
    expect(open.items.map((item) => item.project_id)).toEqual(
      expect.arrayContaining([started, waiting]),
    );
  });

  it('sem permissão de contratos e de campo, não expõe contrato nem a cor de campo', async () => {
    const id = await createProject('SINTETICO Inv restrito ' + ++seq, {
      estimated_assets: 10,
    });
    const token = await limitedUser(['projects:read', 'inventory-items:read']);
    const row = (await overview({ search: 'inv restrito' }, token)).items.find(
      (item) => item.project_id === id,
    );
    expect(row).toMatchObject({
      contract_items: null,
      found_pct: null,
      services: null,
      situation: 'open',
    });
    const none = await limitedUser(['projects:read']);
    await api()
      .get('/api/v1/inventory-overview')
      .set('Authorization', 'Bearer ' + none)
      .expect(403);
    await api().get('/api/v1/inventory-overview').expect(401);
    await api()
      .get('/api/v1/inventory-overview')
      .query({ page_size: '500' })
      .set('Authorization', 'Bearer ' + admin)
      .expect(400);
  });
});
