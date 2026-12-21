import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { fixturePasswords } from '../../fixtures/passwords';
import { UserStatus } from '../../../src/modules/auth/domain/enums/user.enums';
import { UserEntity } from '../../../src/modules/auth/infrastructure/persistence/user.entity';
import { CompanyUnitEntity } from '../../../src/modules/companies/infrastructure/persistence/company-unit.entity';
import { InventoryItemStatus } from '../../../src/modules/inventory-items/domain/enums/inventory-item-status.enum';
import { InventoryItemEntity } from '../../../src/modules/inventory-items/infrastructure/persistence/inventory-item.entity';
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

interface Indicators {
  addresses: { count: number } | null;
  inventory: {
    located_items: number;
    completion_pct: string | null;
    fair_value: string | null;
    valued_items: number;
  } | null;
  technicians: { expenses: string; pct_alert: boolean } | null;
  expenses: { non_reimbursable: string; unclassified: number } | null;
  budget: {
    settings_missing: boolean;
    inventory: string | null;
    expenses: string | null;
  } | null;
}

describe('Indicadores do Resumo do projeto (e2e)', () => {
  let app: INestApplication, ds: DataSource, admin: string;
  let seq = 0;
  const api = () => request(app.getHttpServer());
  const indicators = async (id: number, token = admin) =>
    (
      await api()
        .get(`/api/v1/projects/${id}/registration-indicators`)
        .set('Authorization', 'Bearer ' + token)
        .expect(200)
    ).body as Indicators;
  const unit = async () => {
    const repo = ds.getRepository(CompanyUnitEntity);
    return repo.save(
      repo.create({
        organizationId: 1,
        companyId: 1,
        name: `SINTETICO Unidade ${++seq}`,
        status: 'active' as CompanyUnitEntity['status'],
      }),
    );
  };
  const createProject = async (contract: object) =>
    (
      (
        await api()
          .post('/api/v1/projects/with-contract')
          .set('Authorization', 'Bearer ' + admin)
          .send({
            project: {
              company_id: 1,
              name: 'SINTETICO Indicadores ' + ++seq,
              start_date: '2026-01-01',
              end_date: '2026-03-31',
              units: [
                { company_unit_id: (await unit()).id, estimated_assets: 100 },
                { company_unit_id: (await unit()).id, estimated_assets: 60 },
              ],
            },
            contract: {
              contracted_on: '2026-01-10',
              original_value: '10000.00',
              estimated_assets: 160,
              services: ['Inventário'],
              ...contract,
            },
          })
          .expect(201)
      ).body as { project: { id: number } }
    ).project.id;
  const item = (
    projectId: number,
    status: InventoryItemStatus,
    usedValue: string | null,
  ) =>
    ds.getRepository(InventoryItemEntity).save(
      ds.getRepository(InventoryItemEntity).create({
        organizationId: 1,
        projectId,
        status,
        usedValue,
      }),
    );
  const limitedUser = async (keys: string[]) => {
    const users = ds.getRepository(UserEntity),
      roles = ds.getRepository(RoleEntity);
    const base = await users.findOneByOrFail({ login: 'org.admin' });
    const login = `indicators.limited.${++seq}`;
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
        name: `Indicadores limitado ${seq}`,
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

  it('sem parâmetros financeiros vigentes, o orçado fica em branco', async () => {
    const id = await createProject({ expenses_paid_by: 'company' });
    const body = await indicators(id);
    expect(body.budget).toMatchObject({
      settings_missing: true,
      inventory: null,
      expenses: null,
    });
  });

  it('calcula execução, custos e orçado com os parâmetros vigentes', async () => {
    const defaults = (
      await api()
        .get('/api/v1/finance-settings/defaults')
        .set('Authorization', 'Bearer ' + admin)
        .expect(200)
    ).body as Record<string, unknown>;
    await api()
      .post('/api/v1/finance-settings')
      .set('Authorization', 'Bearer ' + admin)
      .send({
        valid_from: '2026-01-01',
        reason: 'Parametros do teste',
        values: defaults,
      })
      .expect(201);
    const id = await createProject({
      expenses_paid_by: 'company',
      budgeted_months: 3,
    });
    await item(id, InventoryItemStatus.EVALUATED, '100.50');
    await item(id, InventoryItemStatus.DIVERGENT, '200.00');
    await item(id, InventoryItemStatus.PENDING, null);
    await item(id, InventoryItemStatus.NOT_FOUND, null);
    await item(id, InventoryItemStatus.REMOVED, '999.00');
    const body = await indicators(id);
    expect(body.addresses).toEqual({ count: 2 });
    // 3 localizados de 160 do contrato; valor justo só dos itens na base.
    expect(body.inventory).toEqual({
      located_items: 3,
      completion_pct: '1.9',
      fair_value: '300.50',
      valued_items: 2,
    });
    expect(body.technicians).toMatchObject({
      expenses: '0.00',
      pct_alert: false,
    });
    expect(body.expenses).toEqual({
      non_reimbursable: '0.00',
      unclassified: 0,
    });
    // 160 itens ÷ 80 por dia × R$ 185 = R$ 370; 20% de R$ 10.000 = R$ 2.000.
    expect(body.budget).toMatchObject({
      settings_missing: false,
      inventory: '370.00',
      expenses: '2000.00',
    });
    const contract = (
      (
        await api()
          .get(`/api/v1/projects/${id}/contracts`)
          .set('Authorization', 'Bearer ' + admin)
          .expect(200)
      ).body as Array<{ data: { budgeted_months: number | null } }>
    )[0];
    expect(contract.data.budgeted_months).toBe(3);
  });

  it('despesas do cliente não têm orçado de despesas; meses inválidos são recusados', async () => {
    const id = await createProject({ expenses_paid_by: 'client' });
    expect((await indicators(id)).budget?.expenses).toBeNull();
    await api()
      .post('/api/v1/projects/with-contract')
      .set('Authorization', 'Bearer ' + admin)
      .send({
        project: { company_id: 1, name: 'SINTETICO Meses ' + ++seq },
        contract: { services: [], budgeted_months: 0 },
      })
      .expect(400);
  });

  it('cada grupo só aparece com a permissão do módulo de origem', async () => {
    const id = await createProject({});
    const token = await limitedUser(['projects:read', 'inventory-items:read']);
    const body = await indicators(id, token);
    expect(body.inventory).not.toBeNull();
    expect(body.addresses).toBeNull();
    expect(body.technicians).toBeNull();
    expect(body.expenses).toBeNull();
    expect(body.budget).toBeNull();
    // Sem itens do contrato visíveis, não há % concluído a calcular.
    expect(body.inventory?.completion_pct).toBeNull();
    const none = await limitedUser(['projects:read']);
    expect(await indicators(id, none)).toEqual({
      addresses: null,
      inventory: null,
      technicians: null,
      expenses: null,
      budget: null,
    });
    await api()
      .get(`/api/v1/projects/${id}/registration-indicators`)
      .expect(401);
  });
});
