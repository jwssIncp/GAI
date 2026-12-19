import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { ContractEntity } from '../../../src/modules/contracts/contract.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
import { ProjectAuditLogEntity } from '../../../src/modules/projects/infrastructure/persistence/project-audit-log.entity';
import {
  createTestApp,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';

describe('Projeto criado junto com o contrato (e2e)', () => {
  let app: INestApplication, ds: DataSource, admin: string, user: string;
  let seq = 0;
  const post = (body: object, token = admin) =>
    request(app.getHttpServer())
      .post('/api/v1/projects/with-contract')
      .set('Authorization', 'Bearer ' + token)
      .send(body);
  const body = (contract: object = {}, project: object = {}) => ({
    project: {
      organization_id: 1,
      company_id: 1,
      name: 'SINTETICO Cadastro rápido ' + ++seq,
      ...project,
    },
    contract: {
      contracted_on: '2026-12-01',
      original_value: '48000.00',
      segment: 'SAUDE',
      services: ['Inventário', 'CPC 27'],
      estimated_assets: 1200,
      expenses_paid_by: 'client',
      tags_paid_by: 'company',
      ...contract,
    },
  });
  const counts = async () => ({
    projects: await ds.getRepository(ProjectEntity).count(),
    contracts: await ds.getRepository(ContractEntity).count(),
    audits: await ds.getRepository(ProjectAuditLogEntity).count(),
  });

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    ds = app.get(DataSource);
    admin = await loginAsOrgAdmin(app);
    user = await loginAsOrgUser(app);
  });
  afterAll(async () => {
    await app?.close();
  });

  it('cria o projeto em rascunho e o contrato ativo com a empresa do projeto e o código como número', async () => {
    const res = (
      await post(
        body(
          {},
          {
            start_date: '2026-12-15',
            end_date: '2027-03-31',
          },
        ),
      ).expect(201)
    ).body as {
      project: { id: number; code: string; status: string };
      contract_id: number;
    };
    expect(res.project.code).toMatch(/^PRJ-[A-F0-9]{12}$/);
    expect(res.project).toMatchObject({
      status: 'draft',
    });
    const contract = await ds
      .getRepository(ContractEntity)
      .findOneByOrFail({ id: res.contract_id });
    expect(contract).toMatchObject({
      projectId: res.project.id,
      companyId: 1,
      number: res.project.code,
    });
    expect(contract.data).toMatchObject({
      status: 'active',
      starts_on: '2026-12-15',
      ends_on: '2027-03-31',
      currency: 'BRL',
      original_value: '48000.00',
      current_value: '48000.00',
      segment: 'SAUDE',
      estimated_assets: 1200,
      expenses_paid_by: 'client',
      tags_paid_by: 'company',
    });
    expect([...contract.data.services].sort()).toEqual([
      'CPC 27',
      'Inventário',
    ]);
  });

  it('usa o número informado e, sem código, o código gerado do projeto', async () => {
    const own = (await post(body({ number: ' CT-77 ' })).expect(201)).body as {
      contract_id: number;
    };
    expect(
      (
        await ds
          .getRepository(ContractEntity)
          .findOneByOrFail({ id: own.contract_id })
      ).number,
    ).toBe('CT-77');
    const auto = (await post(body()).expect(201)).body as {
      project: { code: string };
      contract_id: number;
    };
    expect(auto.project.code).toMatch(/^PRJ-/);
    expect(
      (
        await ds
          .getRepository(ContractEntity)
          .findOneByOrFail({ id: auto.contract_id })
      ).number,
    ).toBe(auto.project.code);
  });

  it('sem vigência nem datas previstas, o contrato nasce como rascunho', async () => {
    const res = (await post(body({ original_value: null })).expect(201))
      .body as { contract_id: number };
    const contract = await ds
      .getRepository(ContractEntity)
      .findOneByOrFail({ id: res.contract_id });
    expect(contract.data).toMatchObject({ status: 'draft', starts_on: null });
  });

  it('não grava nada quando o contrato é recusado (número repetido ou origem inexistente)', async () => {
    await post(body({ number: 'CT-DUP' })).expect(201);
    const before = await counts();
    await post(body({ number: 'CT-DUP' })).expect(409);
    // Sem parâmetros financeiros a origem é recusada antes (409); com eles, 400.
    await post(body({ commercial_origin_code: 'nao_existe' })).expect((r) =>
      expect([400, 409]).toContain(r.status),
    );
    await post(body({ original_value: '12,50' })).expect(400);
    expect(await counts()).toEqual(before);
  });

  it('não grava nada quando o projeto é recusado', async () => {
    const before = await counts();
    await post(body({}, { company_id: 999999 })).expect((r) =>
      expect([400, 404, 409]).toContain(r.status),
    );
    await post(body({}, { name: '' })).expect(400);
    expect(await counts()).toEqual(before);
  });

  it('exige permissão de criar projeto e de editar contrato', async () => {
    const before = await counts();
    await post(body(), user).expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/projects/with-contract')
      .send(body())
      .expect(401);
    expect(await counts()).toEqual(before);
  });

  it('grava a natureza do cliente no contrato e recusa valor fora da lista', async () => {
    const res = (await post(body({ client_sector: 'public' })).expect(201))
      .body as { contract_id: number };
    const contract = await ds
      .getRepository(ContractEntity)
      .findOneByOrFail({ id: res.contract_id });
    expect(contract.data.client_sector).toBe('public');
    const before = await counts();
    await post(body({ client_sector: 'publico' })).expect(400);
    expect(await counts()).toEqual(before);
  });

  it('sugere os segmentos já usados, uma grafia por segmento', async () => {
    await post(body({ segment: 'Logística' })).expect(201);
    await post(body({ segment: 'Logística' })).expect(201);
    await post(body({ segment: '  LOGISTICA ' })).expect(201);
    await post(body({ segment: 'Indústria' })).expect(201);
    const get = (token?: string) => {
      const r = request(app.getHttpServer()).get(
        '/api/v1/contracts/segment-options',
      );
      return token ? r.set('Authorization', 'Bearer ' + token) : r;
    };
    const res = (await get(admin).expect(200)).body as { segments: string[] };
    expect(res.segments.filter((s) => /^log[ií]stica$/i.test(s))).toEqual([
      'Logística',
    ]);
    expect(res.segments).toContain('Indústria');
    expect(res.segments).toEqual(
      [...res.segments].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    );
    await get(user).expect(403);
    await get().expect(401);
  });
});
