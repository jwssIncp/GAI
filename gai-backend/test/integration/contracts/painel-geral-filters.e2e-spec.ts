import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';
import { PermissionEntity } from '../../../src/modules/users/infrastructure/persistence/permission.entity';

/**
 * Filtros do Painel Geral pelo contrato (como no sistema anterior): ano e mês do contrato,
 * janela por dia/mês em todos os anos, vários serviços, segmento, UF e quantidade de itens.
 * Valem para os indicadores, o dashboard e a listagem de projetos.
 */
describe('Painel Geral: filtros pelo contrato (e2e)', () => {
  let app: INestApplication, admin: string, user: string;
  const ids: Record<string, number> = {};
  const get = (path: string, token = admin) =>
    request(app.getHttpServer())
      .get('/api/v1' + path)
      .set('Authorization', 'Bearer ' + token);
  const listed = async (query: string) =>
    (
      (await get('/projects?page_size=100&' + query).expect(200)).body as {
        items: Array<{ id: number }>;
      }
    ).items
      .map((item) => item.id)
      .filter((id) => Object.values(ids).includes(id))
      .sort((a, b) => a - b);
  const expected = (...names: string[]) =>
    names.map((name) => ids[name]).sort((a, b) => a - b);

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    admin = await loginAsOrgAdmin(app);
    user = await loginAsOrgUser(app);
    const company = async (name: string, state: string) =>
      (
        await request(app.getHttpServer())
          .post('/api/v1/companies')
          .set('Authorization', 'Bearer ' + admin)
          .send({ organization_id: 1, name, state })
          .expect(201)
      ).body.id as number;
    const mg = await company('SINTETICO Filtro MG', 'MG');
    const sp = await company('SINTETICO Filtro SP', 'SP');
    const create = async (
      name: string,
      companyId: number,
      contract: Record<string, unknown>,
    ) => {
      ids[name] = (
        await request(app.getHttpServer())
          .post('/api/v1/projects/with-contract')
          .set('Authorization', 'Bearer ' + admin)
          .send({
            project: { organization_id: 1, company_id: companyId, name },
            contract: {
              original_value: '10000.00',
              expenses_paid_by: 'client',
              tags_paid_by: 'company',
              ...contract,
            },
          })
          .expect(201)
      ).body.project.id as number;
    };
    await create('alfa', mg, {
      contracted_on: '2025-03-10',
      segment: 'SAUDE',
      client_sector: 'public',
      services: ['Inventário', 'CPC 27'],
      estimated_assets: 500,
    });
    await create('beta', sp, {
      contracted_on: '2026-03-25',
      segment: 'INDUSTRIA',
      client_sector: 'private',
      services: ['Inventário'],
      estimated_assets: 2000,
    });
    await create('gama', mg, {
      contracted_on: '2026-11-20',
      segment: 'SAUDE',
      services: ['Vistoria', 'CPC 27', 'Inventário'],
      estimated_assets: 900,
    });
    await create('delta', sp, {
      contracted_on: '2024-12-28',
      segment: 'INDUSTRIA',
      services: ['Conciliação'],
      estimated_assets: 100,
    });
  });
  afterAll(async () => {
    await app?.close();
  });

  it('lista as opções dos filtros a partir dos contratos', async () => {
    const options = (
      await get('/organization-overview/filter-options').expect(200)
    ).body as { years: number[]; segments: string[]; states: string[] };
    expect(options.years).toEqual(expect.arrayContaining([2026, 2025, 2024]));
    expect(options.years).toEqual([...options.years].sort((a, b) => b - a));
    expect(options.segments).toEqual(
      expect.arrayContaining(['INDUSTRIA', 'SAUDE']),
    );
    expect(options.states).toEqual(expect.arrayContaining(['MG', 'SP']));
    await get('/organization-overview/filter-options', user).expect(403);
  });

  it('filtra por ano e mês do contrato, em qualquer ano', async () => {
    expect(await listed('contract_year=2026')).toEqual(
      expected('beta', 'gama'),
    );
    expect(await listed('contract_month=3')).toEqual(expected('alfa', 'beta'));
    expect(await listed('contract_year=2026&contract_month=3')).toEqual(
      expected('beta'),
    );
  });

  it('filtra pela janela de dia e mês em todos os anos, inclusive atravessando o ano', async () => {
    // "Até 31/03": de 01/01 a 31/03 de qualquer ano.
    expect(await listed('contract_md_to=331')).toEqual(
      expected('alfa', 'beta'),
    );
    // 15/11 a 15/01: atravessa a virada do ano.
    expect(await listed('contract_md_from=1115&contract_md_to=0115')).toEqual(
      expected('gama', 'delta'),
    );
    await get('/projects?contract_md_to=1332').expect(400);
  });

  it('exige todos os serviços marcados e combina segmento, UF e quantidade de itens', async () => {
    expect(
      await listed('service=' + encodeURIComponent('Inventário,CPC 27')),
    ).toEqual(expected('alfa', 'gama'));
    expect(await listed('segment=SAUDE&contract_state=MG')).toEqual(
      expected('alfa', 'gama'),
    );
    expect(await listed('assets_min=500&assets_max=1000')).toEqual(
      expected('alfa', 'gama'),
    );
  });

  it('filtra pela natureza do cliente registrada no contrato', async () => {
    expect(await listed('client_sector=public')).toEqual(expected('alfa'));
    expect(await listed('client_sector=private')).toEqual(expected('beta'));
    await get('/projects?client_sector=publico').expect(400);
  });

  it('aplica os mesmos filtros nos indicadores e no dashboard', async () => {
    const query = 'contract_year=2026&segment=SAUDE';
    expect(
      (await get('/organization-overview?' + query).expect(200)).body
        .total_projects,
    ).toBe(1);
    const commercial = (
      await get('/organization-overview/commercial?' + query).expect(200)
    ).body as { totals: Array<{ count: number }> };
    expect(commercial.totals.map((total) => total.count)).toEqual([1]);
  });

  it('não deixa quem não tem os indicadores comerciais filtrar pelo contrato', async () => {
    const repo = app.get(DataSource).getRepository(PermissionEntity);
    const commercial = await repo.findOneByOrFail({
      key: 'commercial-indicators:read',
    });
    await repo.update(commercial.id, { key: 'temporarily-absent-commercial' });
    try {
      await get('/projects?segment=SAUDE').expect(403);
      await get('/projects?contract_year=2026').expect(403);
      await get('/projects?client_sector=public').expect(403);
      await get('/organization-overview/filter-options').expect(403);
      // Sem filtro pelo contrato a lista continua normal.
      await get('/projects').expect(200);
    } finally {
      await repo.update(commercial.id, { key: 'commercial-indicators:read' });
    }
  });
});
