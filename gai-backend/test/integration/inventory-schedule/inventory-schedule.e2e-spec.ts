import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  loginAsAdmin,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';
import { RoleEntity } from '../../../src/modules/users/infrastructure/persistence/role.entity';
import { RolePermissionEntity } from '../../../src/modules/users/infrastructure/persistence/role-permission.entity';
import { PermissionEntity } from '../../../src/modules/users/infrastructure/persistence/permission.entity';
import { UserEntity } from '../../../src/modules/auth/infrastructure/persistence/user.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
import { ProjectStatus } from '../../../src/modules/projects/domain/enums/project-status.enum';
import { CompanyEntity } from '../../../src/modules/companies/infrastructure/persistence/company.entity';
import { CompanyUnitEntity } from '../../../src/modules/companies/infrastructure/persistence/company-unit.entity';
import {
  PreparationAnswerEntity,
  PreparationTemplateEntity,
  PreparationTemplateVersionEntity,
  ProjectPreparationEntity,
} from '../../../src/modules/project-preparation/preparation.entity';

interface Row {
  id: number;
  code: number;
  position: number;
  revision: number;
  status: string;
  [field: string]: unknown;
}

describe('Cronograma do inventário: sugestão do kick-off, edição por linha e concorrência', () => {
  let app: INestApplication,
    ds: DataSource,
    admin: string,
    platform: string,
    user: string,
    roleId: number,
    adminId: number,
    project: number,
    other: number,
    foreign: number,
    kickoff: number,
    units: number[];
  const h = (token: string) => ({ Authorization: `Bearer ${token}` });
  const server = () => app.getHttpServer();
  const base = (p = project) => `/api/v1/projects/${p}/inventory-schedule`;
  const get = (path: string, token = admin) =>
    request(server()).get(path).set(h(token));
  const post = (path: string, body: object, token = admin) =>
    request(server()).post(path).set(h(token)).send(body);
  const patch = (path: string, body: object, token = admin) =>
    request(server()).patch(path).set(h(token)).send(body);
  const put = (path: string, body: object, token = admin) =>
    request(server()).put(path).set(h(token)).send(body);
  const del = (path: string, token = admin) =>
    request(server()).delete(path).set(h(token));
  const schedule = async (p = project, token = admin) => {
    const res = await get(base(p), token);
    expect(res.status).toBe(200);
    return res.body as {
      revision: number;
      can_edit: boolean;
      rows: Row[];
    };
  };
  async function grant(keys: string[]) {
    const repo = ds.getRepository(RolePermissionEntity);
    await repo.delete({ roleId });
    const permissions = await ds.getRepository(PermissionEntity).find();
    await repo.save(
      permissions
        .filter((p) => keys.includes(p.key))
        .map((p) => ({ roleId, permissionId: p.id })),
    );
  }
  async function setAllocations(
    value: Array<{ unit_id: number; quantity: number }>,
  ) {
    await ds
      .getRepository(PreparationAnswerEntity)
      .update(
        { preparationId: kickoff, questionId: 'unit-allocation' },
        { value },
      );
  }

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    ds = app.get(DataSource);
    admin = await loginAsOrgAdmin(app);
    platform = await loginAsAdmin(app);
    user = await loginAsOrgUser(app);
    roleId = (
      await ds.getRepository(RoleEntity).findOneByOrFail({ name: 'Operador' })
    ).id;
    adminId = (
      await ds.getRepository(UserEntity).findOneByOrFail({ login: 'org.admin' })
    ).id;
    project = (
      await post('/api/v1/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Cronograma A',
      })
    ).body.id as number;
    other = (
      await post('/api/v1/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Cronograma B',
      })
    ).body.id as number;
    const org = (
      await post(
        '/api/v1/organizations',
        { legal_name: 'Cronograma Outra Org', cnpj: '11444777000161' },
        platform,
      )
    ).body.id as number;
    const company = (
      await post(
        '/api/v1/companies',
        { organization_id: org, name: 'Outra empresa' },
        platform,
      )
    ).body.id as number;
    foreign = (
      await post(
        '/api/v1/projects',
        { organization_id: org, company_id: company, name: 'Privado' },
        platform,
      )
    ).body.id as number;
    expect(foreign).toBeGreaterThan(0);
    const unitRepo = ds.getRepository(CompanyUnitEntity);
    units = [];
    for (const [name, address, number, city, state] of [
      ['Matriz', 'Rua das Flores', '10', 'São Paulo', 'sp'],
      ['Filial', 'Av. Brasil', '200', 'Campo Grande', 'MS'],
      ['Depósito', null, null, 'Curitiba', 'PR'],
    ] as const)
      units.push(
        (
          await unitRepo.save(
            unitRepo.create({
              organizationId: 1,
              companyId: 1,
              name,
              address,
              number,
              city,
              state,
            }),
          )
        ).id,
      );
    // Modelo e versão reais: no MySQL a chave estrangeira exige a versão na organização.
    const template = await ds.getRepository(PreparationTemplateEntity).save(
      ds.getRepository(PreparationTemplateEntity).create({
        organizationId: 1,
        name: 'Kick-off',
        kind: 'kickoff',
      }),
    );
    const templateVersion = await ds
      .getRepository(PreparationTemplateVersionEntity)
      .save(
        ds.getRepository(PreparationTemplateVersionEntity).create({
          organizationId: 1,
          templateId: template.id,
          version: 1,
          name: 'Kick-off',
          questions: [],
          createdById: adminId,
        }),
      );
    const prep = await ds.getRepository(ProjectPreparationEntity).save(
      ds.getRepository(ProjectPreparationEntity).create({
        organizationId: 1,
        projectId: project,
        templateVersionId: templateVersion.id,
        kind: 'kickoff',
        title: 'Kick-off',
        status: 'in_progress',
        revision: 1,
        createdById: adminId,
        snapshot: {
          name: 'Kick-off',
          version: 1,
          questions: [
            {
              id: 'unit-allocation',
              label: 'ENDEREÇOS',
              type: 'unit_allocations',
              required: false,
              order: 1,
            },
            {
              id: 'project-contact',
              label: 'FOCAL PROJETO',
              type: 'contact',
              required: false,
              order: 2,
            },
          ],
        } as never,
      }),
    );
    kickoff = prep.id;
    const answers = ds.getRepository(PreparationAnswerEntity);
    await answers.save([
      answers.create({
        organizationId: 1,
        projectId: project,
        preparationId: kickoff,
        questionId: 'unit-allocation',
        state: 'completed',
        value: [
          { unit_id: units[0], quantity: 120 },
          { unit_id: units[1], quantity: 45 },
        ],
        answeredById: adminId,
      }),
      answers.create({
        organizationId: 1,
        projectId: project,
        preparationId: kickoff,
        questionId: 'project-contact',
        state: 'completed',
        value: { name: 'KARLA', phone: '31 8822-9091' },
        answeredById: adminId,
      }),
    ]);
  });
  afterAll(async () => {
    await app?.close();
  });

  it('registra as permissões, exige sessão e permissão e isola organizações', async () => {
    expect(
      (await ds.getRepository(PermissionEntity).find()).filter(
        (p) => p.resource === 'inventory-schedule',
      ),
    ).toHaveLength(2);
    expect((await request(server()).get(base())).status).toBe(401);
    await grant([]);
    expect((await get(base(), user)).status).toBe(403);
    expect((await get(base(foreign))).status).toBe(403);
    expect((await post(base(foreign) + '/rows', { rows: [{}] })).status).toBe(
      403,
    );
  });

  it('sugere as unidades do kick-off uma única vez, com UF, cidade, quantidade e focal', async () => {
    const first = await schedule();
    expect(first.can_edit).toBe(true);
    expect(first.rows).toHaveLength(2);
    expect(first.rows[0]).toMatchObject({
      code: 1,
      position: 1,
      address: 'Rua das Flores, 10',
      state: 'SP',
      city: 'São Paulo',
      expected_quantity: 120,
      found_quantity: null,
      contact: 'KARLA',
      phone: '31 8822-9091',
      status: 'waiting',
      source_unit_id: units[0],
    });
    const company = await ds
      .getRepository(CompanyEntity)
      .findOneByOrFail({ id: 1 });
    expect(first.rows[0].company).toBe(company.name);
    expect(first.rows[1]).toMatchObject({ code: 2, state: 'MS' });
    // Ler de novo não duplica.
    expect((await schedule()).rows).toHaveLength(2);
    // Removida, a unidade não volta.
    const removed = first.rows[1];
    expect(
      (await del(base() + `/rows/${removed.id}?revision=${removed.revision}`))
        .status,
    ).toBe(200);
    expect((await schedule()).rows.map((r) => r.code)).toEqual([1]);
    // Unidade nova no kick-off entra na próxima leitura, com o próximo código.
    await setAllocations([
      { unit_id: units[0], quantity: 120 },
      { unit_id: units[1], quantity: 45 },
      { unit_id: units[2], quantity: 7 },
    ]);
    const after = await schedule();
    expect(after.rows.map((r) => r.code)).toEqual([1, 3]);
    expect(after.rows[1]).toMatchObject({
      address: 'Depósito',
      city: 'Curitiba',
      state: 'PR',
      expected_quantity: 7,
    });
  });

  it('quem só consulta não cria o cronograma nem recebe sugestões', async () => {
    await grant(['inventory-schedule:read']);
    const view = await schedule(other, user);
    expect(view).toMatchObject({ revision: 0, can_edit: false, rows: [] });
    expect(
      (await post(base(other) + '/rows', { rows: [{}] }, user)).status,
    ).toBe(403);
  });

  it('edita a linha com a revisão dela, valida os campos e recusa a revisão antiga', async () => {
    const [row] = (await schedule()).rows;
    const ok = await patch(base() + `/rows/${row.id}`, {
      revision: row.revision,
      values: {
        found_quantity: 118,
        start_date: '2026-12-20',
        technician: ' João ',
        state: 'rj',
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      found_quantity: 118,
      start_date: '2026-12-20',
      technician: 'João',
      state: 'RJ',
      revision: row.revision + 1,
    });
    const stale = await patch(base() + `/rows/${row.id}`, {
      revision: row.revision,
      values: { technician: 'Outro' },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code ?? stale.body.error?.code).toBeDefined();
    for (const values of [
      { state: 'XYZ' },
      { expected_quantity: '12' },
      { found_quantity: -1 },
      { end_date: '2026-02-30' },
      { status: 'feito' },
      { client_code: 'x'.repeat(101) },
    ])
      expect(
        (
          await patch(base() + `/rows/${row.id}`, {
            revision: row.revision + 1,
            values,
          })
        ).status,
      ).toBe(400);
    // Sem mudança: devolve a linha como está, sem nova revisão.
    const same = await patch(base() + `/rows/${row.id}`, {
      revision: row.revision + 1,
      values: { technician: 'João' },
    });
    expect(same.body.revision).toBe(row.revision + 1);
    // Texto vazio vira nulo.
    const cleared = await patch(base() + `/rows/${row.id}`, {
      revision: row.revision + 1,
      values: { technician: '' },
    });
    expect(cleared.body).toMatchObject({
      technician: null,
      revision: row.revision + 2,
    });
  });

  it('adiciona linhas no fim ou numa posição e devolve linha removida com o mesmo código', async () => {
    const end = await post(base() + '/rows', { rows: [{}] });
    expect(end.status).toBe(201);
    expect(end.body.rows[0]).toMatchObject({ code: 4, position: 3 });
    const top = await post(base() + '/rows', {
      rows: [{ values: { company: 'Primeira' } }],
      position: 0,
    });
    expect(top.body.rows[0]).toMatchObject({ code: 5, position: 1 });
    expect((await schedule()).rows.map((r) => r.code)).toEqual([5, 1, 3, 4]);
    // Código 2 foi removido antes: volta com o mesmo número.
    const back = await post(base() + '/rows', {
      rows: [{ code: 2, values: { company: 'Volta' } }],
      position: 2,
    });
    expect(back.status).toBe(201);
    expect((await schedule()).rows.map((r) => r.code)).toEqual([5, 1, 2, 3, 4]);
    expect((await post(base() + '/rows', { rows: [{ code: 2 }] })).status).toBe(
      409,
    );
    expect(
      (await post(base() + '/rows', { rows: [{ code: 99 }] })).status,
    ).toBe(400);
    expect(
      (await post(base() + '/rows', { rows: [{ values: { state: '1' } }] }))
        .status,
    ).toBe(400);
  });

  it('muda a situação em lote e limpa o conteúdo sem trocar o Código Investor', async () => {
    const rows = (await schedule()).rows.slice(0, 2);
    const refs = rows.map((r) => ({ id: r.id, revision: r.revision }));
    const done = await post(base() + '/rows/bulk', {
      action: 'status',
      status: 'completed',
      rows: refs,
    });
    expect(done.status).toBe(201);
    expect(done.body.rows.map((r: Row) => r.status)).toEqual([
      'completed',
      'completed',
    ]);
    const stale = await post(base() + '/rows/bulk', {
      action: 'status',
      status: 'cancelled',
      rows: refs,
    });
    expect(stale.status).toBe(409);
    const fresh = done.body.rows as Row[];
    const clear = await post(base() + '/rows/bulk', {
      action: 'clear',
      rows: [{ id: fresh[1].id, revision: fresh[1].revision }],
    });
    expect(clear.status).toBe(201);
    expect(clear.body.rows[0]).toMatchObject({
      code: fresh[1].code,
      status: 'completed',
      address: null,
      expected_quantity: null,
      contact: null,
    });
    expect(
      (
        await post(base() + '/rows/bulk', {
          action: 'status',
          rows: [{ id: fresh[0].id, revision: 99 }],
        })
      ).status,
    ).toBe(400);
  });

  it('reordena só com a revisão atual e a lista completa', async () => {
    const view = await schedule();
    const ids = view.rows.map((r) => r.id).reverse();
    expect(
      (
        await put(base() + '/order', {
          revision: view.revision + 5,
          row_ids: ids,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await put(base() + '/order', {
          revision: view.revision,
          row_ids: ids.slice(1),
        })
      ).status,
    ).toBe(409);
    const ok = await put(base() + '/order', {
      revision: view.revision,
      row_ids: ids,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.rows.map((r: Row) => r.id)).toEqual(ids);
    expect(ok.body.revision).toBe(view.revision + 1);
  });

  it('restaurar sugestão apaga as linhas e remonta pelo kick-off, com histórico', async () => {
    const view = await schedule();
    expect(
      (await post(base() + '/restore-suggestion', { revision: 1 })).status,
    ).toBe(409);
    const ok = await post(base() + '/restore-suggestion', {
      revision: view.revision,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.rows.map((r: Row) => [r.code, r.source_unit_id])).toEqual([
      [1, units[0]],
      [2, units[1]],
      [3, units[2]],
    ]);
    const history = await get(base() + '/history');
    expect(history.status).toBe(200);
    const operations = (history.body.items as Array<{ operation: string }>).map(
      (i) => i.operation,
    );
    expect(operations[0]).toBe('SUGGESTION_RESTORED');
    expect(operations).toEqual(
      expect.arrayContaining([
        'SUGGESTION_APPLIED',
        'ROW_UPDATED',
        'ROW_DELETED',
        'ROW_CREATED',
        'ROWS_STATUS_CHANGED',
        'ROWS_CLEARED',
        'ROWS_REORDERED',
      ]),
    );
    const updated = (
      history.body.items as Array<{
        operation: string;
        changes: {
          fields?: Record<string, { before: unknown; after: unknown }>;
        };
        performed_by_name: string | null;
        row_code: number | null;
      }>
    ).find(
      (i) => i.operation === 'ROW_UPDATED' && i.changes.fields?.found_quantity,
    );
    expect(updated).toMatchObject({
      row_code: 1,
      changes: { fields: { found_quantity: { before: null, after: 118 } } },
    });
    expect(updated?.performed_by_name).toBeTruthy();
  });

  it('projeto encerrado só permite consultar', async () => {
    await ds
      .getRepository(ProjectEntity)
      .update({ id: project }, { status: ProjectStatus.FINISHED });
    const view = await schedule();
    expect(view.can_edit).toBe(false);
    const [row] = view.rows;
    expect(
      (
        await patch(base() + `/rows/${row.id}`, {
          revision: row.revision,
          values: { technician: 'X' },
        })
      ).status,
    ).toBe(409);
    await ds
      .getRepository(ProjectEntity)
      .update({ id: project }, { status: ProjectStatus.DRAFT });
  });
});
