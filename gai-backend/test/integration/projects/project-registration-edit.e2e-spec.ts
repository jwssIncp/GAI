import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { fixturePasswords } from '../../fixtures/passwords';
import { UserStatus } from '../../../src/modules/auth/domain/enums/user.enums';
import { UserEntity } from '../../../src/modules/auth/infrastructure/persistence/user.entity';
import { CompanyAuditOperation } from '../../../src/modules/companies/domain/enums/company-audit-operation.enum';
import { CompanyUnitEntity } from '../../../src/modules/companies/infrastructure/persistence/company-unit.entity';
import { ProjectUnitAuditLogEntity } from '../../../src/modules/companies/infrastructure/persistence/project-unit-audit-log.entity';
import {
  ContractAmendmentEntity,
  ContractEntity,
  ContractVersionEntity,
} from '../../../src/modules/contracts/contract.entity';
import { ProjectAuditLogEntity } from '../../../src/modules/projects/infrastructure/persistence/project-audit-log.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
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

const SERVICES = ['Inventário'];

interface ProjectBody {
  id: number;
  code: string;
  name: string;
  updated_at: string;
  open_reason: string | null;
  created_by_name: string | null;
  start_date: string | null;
  end_date: string | null;
}
interface RegistrationResult {
  project: ProjectBody;
  contract_id: number | null;
}
interface UnitItem {
  company_unit_id: number;
  estimated_assets: number | null;
}

describe('Edição do cadastro do projeto numa transação (e2e)', () => {
  let app: INestApplication, ds: DataSource, admin: string;
  let seq = 0;
  const api = () => request(app.getHttpServer());
  const patch = (id: number, body: object, token = admin) =>
    api()
      .patch(`/api/v1/projects/${id}/registration`)
      .set('Authorization', 'Bearer ' + token)
      .send(body);
  const unit = async (name: string) => {
    const repo = ds.getRepository(CompanyUnitEntity);
    return repo.save(
      repo.create({
        organizationId: 1,
        companyId: 1,
        name: `${name} ${++seq}`,
        status: 'active' as CompanyUnitEntity['status'],
      }),
    );
  };
  const createProject = async (fields: object = {}) =>
    (
      await api()
        .post('/api/v1/projects')
        .set('Authorization', 'Bearer ' + admin)
        .send({
          company_id: 1,
          name: 'SINTETICO Edição cadastro ' + ++seq,
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          ...fields,
        })
        .expect(201)
    ).body as ProjectBody;
  const createWithContract = async (contract: object = {}) =>
    (
      await api()
        .post('/api/v1/projects/with-contract')
        .set('Authorization', 'Bearer ' + admin)
        .send({
          project: {
            company_id: 1,
            name: 'SINTETICO Edição com contrato ' + ++seq,
            start_date: '2026-01-01',
            end_date: '2026-12-31',
          },
          contract: {
            contracted_on: '2026-01-10',
            original_value: '10000.00',
            services: ['Inventário'],
            ...contract,
          },
        })
        .expect(201)
    ).body as RegistrationResult;
  const contractOf = (id: number) =>
    ds.getRepository(ContractEntity).findOneByOrFail({ id });
  const unitsOf = async (projectId: number) =>
    (
      (
        await api()
          .get(`/api/v1/projects/${projectId}/units`)
          .set('Authorization', 'Bearer ' + admin)
          .expect(200)
      ).body as { items: UnitItem[] }
    ).items;
  const limitedUser = async (keys: string[]) => {
    const users = ds.getRepository(UserEntity),
      roles = ds.getRepository(RoleEntity);
    const base = await users.findOneByOrFail({ login: 'org.admin' });
    const login = `registration.limited.${++seq}`;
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
        name: `Edição limitada ${seq}`,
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

  it('edita só o projeto, com motivo em aberto e auditoria', async () => {
    const project = await createProject();
    const res = (
      await patch(project.id, {
        project: {
          expected_updated_at: project.updated_at,
          name: 'SINTETICO Nome novo',
          open_reason: 'report_draft',
        },
      }).expect(200)
    ).body as RegistrationResult;
    expect(res.contract_id).toBeNull();
    expect(res.project).toMatchObject({
      id: project.id,
      name: 'SINTETICO Nome novo',
      open_reason: 'report_draft',
      created_by_name: 'org.admin',
    });
    const audit = await ds.getRepository(ProjectAuditLogEntity).findOneOrFail({
      where: { projectId: project.id },
      order: { id: 'DESC' },
    });
    expect(audit.changes).toMatchObject({
      open_reason: { before: null, after: 'report_draft' },
    });
    // Valor fora da lista e concorrência desatualizada são recusados.
    await patch(project.id, { project: { open_reason: 'outro' } }).expect(400);
    await patch(project.id, {
      project: { expected_updated_at: project.updated_at, name: 'Outro' },
    }).expect(409);
  });

  it('edita o contrato existente gerando versão com motivo, e sem mudança não gera versão', async () => {
    const created = await createWithContract();
    const id = created.contract_id!;
    const before = await contractOf(id);
    const versions = () =>
      ds.getRepository(ContractVersionEntity).countBy({ contractId: id });
    const initialVersions = await versions();

    // Sem alteração: nenhuma versão nova, nem exige motivo.
    await patch(created.project.id, {
      project: {},
      contract: { id, revision: before.revision, data: { services: SERVICES } },
    }).expect(200);
    expect(await versions()).toBe(initialVersions);

    // Alteração sem motivo: 400 e nada gravado.
    await patch(created.project.id, {
      project: {},
      contract: {
        id,
        revision: before.revision,
        data: { segment: 'SAUDE', services: SERVICES },
      },
    }).expect(400);
    expect((await contractOf(id)).revision).toBe(before.revision);

    const res = (
      await patch(created.project.id, {
        project: {},
        contract: {
          id,
          revision: before.revision,
          data: {
            segment: 'SAUDE',
            year: 2026,
            state: 'sp',
            survey_location: '  Sede  ',
            partner_commission: 'yes',
            services: SERVICES,
          },
        },
        reason: 'Ajuste do cadastro',
      }).expect(200)
    ).body as RegistrationResult;
    expect(res.contract_id).toBe(id);
    const after = await contractOf(id);
    expect(after.revision).toBe(before.revision + 1);
    expect(after.data).toMatchObject({
      status: 'active',
      segment: 'SAUDE',
      year: 2026,
      state: 'SP',
      survey_location: 'Sede',
      partner_commission: 'yes',
      original_value: '10000.00',
    });
    expect(await versions()).toBe(initialVersions + 1);

    // Campos novos validados; valor original segue imutável (409).
    for (const data of [
      { state: 'XX' },
      { year: 2009 },
      { partner_commission: 'talvez' },
      { survey_location: 'x'.repeat(121) },
    ])
      await patch(created.project.id, {
        project: {},
        contract: {
          id,
          revision: after.revision,
          data: { ...data, services: SERVICES },
        },
        reason: 'Dados inválidos',
      }).expect(400);
    await patch(created.project.id, {
      project: {},
      contract: {
        id,
        revision: after.revision,
        data: { original_value: '1.00', services: SERVICES },
      },
      reason: 'Tentativa de mudar o valor',
    }).expect(409);
    // Revisão desatualizada: 409.
    await patch(created.project.id, {
      project: {},
      contract: {
        id,
        revision: before.revision,
        data: { segment: 'X', services: SERVICES },
      },
      reason: 'Revisão antiga',
    }).expect(409);
  });

  it('cria o contrato na edição quando o projeto ainda não tem', async () => {
    const project = await createProject();
    const res = (
      await patch(project.id, {
        project: {},
        contract: {
          data: {
            contracted_on: '2026-01-05',
            original_value: '5000.00',
            services: [],
            state: 'MG',
          },
        },
      }).expect(200)
    ).body as RegistrationResult;
    const contract = await contractOf(res.contract_id!);
    expect(contract).toMatchObject({
      projectId: project.id,
      companyId: 1,
      number: project.code,
    });
    expect(contract.data).toMatchObject({
      status: 'active',
      starts_on: '2026-01-01',
      ends_on: '2026-12-31',
      currency: 'BRL',
      state: 'MG',
    });
    // Sem id, com contrato já existente: 409 em vez de um segundo contrato.
    await patch(project.id, {
      project: {},
      contract: { data: { services: [] } },
    }).expect(409);
  });

  it('registra o aditivo de valor com o próximo número livre', async () => {
    const created = await createWithContract();
    const id = created.contract_id!;
    const amend = (value_delta: string, revision: number) =>
      patch(created.project.id, {
        project: {},
        contract: { id, revision, data: { services: SERVICES } },
        amendment: { value_delta, dated_on: '2026-02-01', installments: 2 },
        reason: 'Aditivo de 30 dias',
      });
    // Aditivo sem motivo: 400.
    await patch(created.project.id, {
      project: {},
      contract: {
        id,
        revision: (await contractOf(id)).revision,
        data: { services: SERVICES },
      },
      amendment: { value_delta: '100.00', dated_on: '2026-02-01' },
    }).expect(400);
    await amend('1500.00', (await contractOf(id)).revision).expect(200);
    await amend('-500.00', (await contractOf(id)).revision).expect(200);
    const contract = await contractOf(id);
    expect(contract.data.current_value).toBe('11000.00');
    const amendments = await ds
      .getRepository(ContractAmendmentEntity)
      .find({ where: { contractId: id }, order: { id: 'ASC' } });
    expect(amendments.map((a) => [a.identifier, a.type])).toEqual([
      ['Aditivo 1', 'value'],
      ['Aditivo 2', 'value'],
    ]);
    expect(contract.data.amendment_installments).toEqual({
      'Aditivo 1': 2,
      'Aditivo 2': 2,
    });
    // Parcelas acima de 24: 400.
    await patch(created.project.id, {
      project: {},
      contract: {
        id,
        revision: contract.revision,
        data: { services: SERVICES },
      },
      amendment: {
        value_delta: '1.00',
        dated_on: '2026-02-01',
        installments: 25,
      },
      reason: 'Parcelas demais',
    }).expect(400);
  });

  it('acrescenta, remove e altera a quantidade das unidades', async () => {
    const a = await unit('Matriz'),
      b = await unit('Filial'),
      c = await unit('Depósito');
    const project = await createProject({
      units: [
        { company_unit_id: a.id, estimated_assets: 10 },
        { company_unit_id: b.id },
      ],
    });
    await patch(project.id, {
      project: {},
      units: [
        { company_unit_id: a.id, estimated_assets: 15 },
        { company_unit_id: c.id, estimated_assets: 3 },
      ],
    }).expect(200);
    const items = await unitsOf(project.id);
    expect(
      items
        .map((i) => [i.company_unit_id, i.estimated_assets])
        .sort((x, y) => x[0]! - y[0]!),
    ).toEqual([
      [a.id, 15],
      [c.id, 3],
    ]);
    const logs = await ds
      .getRepository(ProjectUnitAuditLogEntity)
      .find({ where: { projectId: project.id }, order: { id: 'ASC' } });
    expect(logs.map((l) => [l.companyUnitId, l.operation])).toEqual(
      expect.arrayContaining([
        [b.id, 'REMOVE_PROJECT_UNIT'],
        [c.id, 'ASSIGN_PROJECT_UNIT'],
        [a.id, 'UPDATE'],
      ]),
    );
    expect(
      logs.find(
        (l) =>
          l.companyUnitId === a.id &&
          l.operation === CompanyAuditOperation.UPDATE,
      )?.changes,
    ).toEqual({ estimated_assets: { before: 10, after: 15 } });
    // A unidade removida pode voltar.
    await patch(project.id, {
      project: {},
      units: [
        { company_unit_id: a.id, estimated_assets: 15 },
        { company_unit_id: b.id, estimated_assets: 7 },
        { company_unit_id: c.id, estimated_assets: 3 },
      ],
    }).expect(200);
    expect(
      (await unitsOf(project.id)).find((i) => i.company_unit_id === b.id)
        ?.estimated_assets,
    ).toBe(7);
    // Repetida ou quantidade negativa: 400.
    await patch(project.id, {
      project: {},
      units: [{ company_unit_id: a.id }, { company_unit_id: a.id }],
    }).expect(400);
    await patch(project.id, {
      project: {},
      units: [{ company_unit_id: a.id, estimated_assets: -1 }],
    }).expect(400);
  });

  it('desfaz tudo quando o aditivo falha', async () => {
    const created = await createWithContract();
    const id = created.contract_id!;
    const extra = await unit('Rollback');
    const before = await contractOf(id);
    const versions = await ds
      .getRepository(ContractVersionEntity)
      .countBy({ contractId: id });
    await patch(created.project.id, {
      project: { name: 'SINTETICO Não deve gravar' },
      contract: {
        id,
        revision: before.revision,
        data: { segment: 'NOVO', services: SERVICES },
      },
      amendment: { value_delta: '100.00', dated_on: '2099-01-01' },
      units: [{ company_unit_id: extra.id, estimated_assets: 1 }],
      reason: 'Aditivo com data futura',
    }).expect(400);
    const project = await ds
      .getRepository(ProjectEntity)
      .findOneByOrFail({ id: created.project.id });
    expect(project.name).toBe(created.project.name);
    const after = await contractOf(id);
    expect(after.revision).toBe(before.revision);
    expect(after.data.segment ?? null).toBe(before.data.segment ?? null);
    expect(
      await ds.getRepository(ContractVersionEntity).countBy({ contractId: id }),
    ).toBe(versions);
    expect(await unitsOf(created.project.id)).toEqual([]);
  });

  it('exige as permissões de contrato e de unidades conforme o que muda', async () => {
    const a = await unit('Permissão A'),
      b = await unit('Permissão B');
    const created = await createWithContract();
    const id = created.contract_id!;
    await api()
      .post(`/api/v1/projects/${created.project.id}/units`)
      .set('Authorization', 'Bearer ' + admin)
      .send({ company_unit_id: a.id })
      .expect(201);
    const onlyProject = await limitedUser(['projects:read', 'projects:update']);
    const revision = (await contractOf(id)).revision;

    // Só o projeto: permitido.
    await patch(
      created.project.id,
      { project: { open_reason: 'field' } },
      onlyProject,
    ).expect(200);
    // Contrato, aditivo, acrescentar e remover unidade: 403 e nada gravado.
    await patch(
      created.project.id,
      {
        project: { name: 'SINTETICO Sem permissão' },
        contract: { id, revision, data: { segment: 'X', services: SERVICES } },
        reason: 'Sem permissão',
      },
      onlyProject,
    ).expect(403);
    await patch(
      created.project.id,
      {
        project: {},
        amendment: { value_delta: '1.00', dated_on: '2026-02-01' },
        reason: 'Sem permissão',
      },
      onlyProject,
    ).expect(403);
    await patch(
      created.project.id,
      {
        project: { name: 'SINTETICO Sem permissão' },
        units: [{ company_unit_id: a.id }, { company_unit_id: b.id }],
      },
      onlyProject,
    ).expect(403);
    await patch(
      created.project.id,
      { project: { name: 'SINTETICO Sem permissão' }, units: [] },
      onlyProject,
    ).expect(403);
    // Mesmo conjunto de unidades: não exige permissão de unidades.
    await patch(
      created.project.id,
      { project: {}, units: [{ company_unit_id: a.id }] },
      onlyProject,
    ).expect(200);
    expect(
      (
        await ds
          .getRepository(ProjectEntity)
          .findOneByOrFail({ id: created.project.id })
      ).name,
    ).toBe(created.project.name);
    expect((await contractOf(id)).revision).toBe(revision);
    expect(
      (await unitsOf(created.project.id)).map((i) => i.company_unit_id),
    ).toEqual([a.id]);

    // Sem projects:update a rota inteira é recusada; sem sessão, 401.
    const readOnly = await limitedUser(['projects:read']);
    await patch(created.project.id, { project: {} }, readOnly).expect(403);
    await api()
      .patch(`/api/v1/projects/${created.project.id}/registration`)
      .send({ project: {} })
      .expect(401);
  });
});
