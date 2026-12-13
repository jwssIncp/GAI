import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  loginAsAdmin,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';
import { PreparationQuestion } from '../../../src/modules/project-preparation/domain/preparation.types';
import { PermissionEntity } from '../../../src/modules/users/infrastructure/persistence/permission.entity';
import { RoleEntity } from '../../../src/modules/users/infrastructure/persistence/role.entity';
import { RolePermissionEntity } from '../../../src/modules/users/infrastructure/persistence/role-permission.entity';
import { UserEntity } from '../../../src/modules/auth/infrastructure/persistence/user.entity';
import { ProjectEntity } from '../../../src/modules/projects/infrastructure/persistence/project.entity';
import { ProjectStatus } from '../../../src/modules/projects/domain/enums/project-status.enum';

describe('Project preparation: real HTTP persistence, RBAC and tenant isolation', () => {
  let app: INestApplication;
  let admin: string;
  let platform: string;
  let user: string;
  let project: number;
  let secondProject: number;
  let otherProject: number;
  let otherOrg: number;
  let roleId: number;
  let template: number;
  const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });
  const base = () => `/api/v1/projects/${project}/preparations`;
  const templates = '/api/v1/organizations/1/preparation-templates';
  const q = (
    id: string,
    overrides: Partial<PreparationQuestion> = {},
  ): PreparationQuestion => ({
    id,
    category: 'Geral',
    label: id,
    type: 'text',
    order: 1,
    required: false,
    visible: true,
    allow_not_applicable: false,
    ...overrides,
  });
  const questions = () => [
    q('flag', { type: 'boolean', required: true, order: 0 }),
    q('details', {
      required: true,
      allow_not_applicable: true,
      enabled_when: [{ question_id: 'flag', operator: 'equals', value: true }],
    }),
    q('quantity', { type: 'number', order: 2 }),
    q('sequence', {
      type: 'sequence',
      quantity_question_id: 'quantity',
      order: 3,
    }),
    q('units', { type: 'unit_allocations', order: 4 }),
    q('hidden', { visible: false, order: 5 }),
  ];
  const post = (url: string, body: object = {}, token = admin, status = 201) =>
    request(app.getHttpServer())
      .post(url)
      .set(auth(token))
      .send(body)
      .expect(status);
  const get = (url: string, token = admin, status = 200) =>
    request(app.getHttpServer()).get(url).set(auth(token)).expect(status);
  const patch = (url: string, body: object, token = admin, status = 200) =>
    request(app.getHttpServer())
      .patch(url)
      .set(auth(token))
      .send(body)
      .expect(status);
  const create = async (templateId = template, projectId = project) =>
    (
      await post(`/api/v1/projects/${projectId}/preparations`, {
        template_id: templateId,
        title: 'Preparação sintética',
        scheduled_date: '2028-02-29',
        due_date: '2028-03-31',
      })
    ).body as { id: number; revision: number };
  const answer = (
    question_id: string,
    value: unknown,
    state = 'completed',
    notes?: string,
  ) => ({ question_id, value, state, ...(notes ? { notes } : {}) });
  async function grant(keys: string[]) {
    const ds = app.get(DataSource);
    const repo = ds.getRepository(RolePermissionEntity);
    await repo.delete({ roleId });
    const permissions = await ds.getRepository(PermissionEntity).find();
    await repo.save(
      permissions
        .filter((p) => keys.includes(p.key))
        .map((p) => ({ roleId, permissionId: p.id })),
    );
  }
  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    admin = await loginAsOrgAdmin(app);
    platform = await loginAsAdmin(app);
    user = await loginAsOrgUser(app);
    roleId = (
      await app
        .get(DataSource)
        .getRepository(RoleEntity)
        .findOneByOrFail({ name: 'Operador' })
    ).id;
    project = (
      await post('/api/v1/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Preparação A',
      })
    ).body.id as number;
    secondProject = (
      await post('/api/v1/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Preparação A2',
      })
    ).body.id as number;
    otherOrg = (
      await post(
        '/api/v1/organizations',
        { legal_name: 'Organização B privada', cnpj: '11444777000161' },
        platform,
      )
    ).body.id as number;
    const company = await post(
      '/api/v1/companies',
      {
        organization_id: otherOrg,
        name: 'Empresa B privada',
        corporate_name: 'Empresa B privada',
        document: '11444777000161',
      },
      platform,
    );
    otherProject = (
      await post(
        '/api/v1/projects',
        {
          organization_id: otherOrg,
          company_id: company.body.id as number,
          name: 'Projeto B privado',
        },
        platform,
      )
    ).body.id as number;
    template = (
      await post(templates, {
        name: 'Modelo sintético',
        kind: 'kickoff',
        questions: questions(),
      })
    ).body.id as number;
  });
  afterAll(async () => {
    await app?.close();
  });

  it('registers all four organizational permissions in the live catalog', async () => {
    const permissions = await app
      .get(DataSource)
      .getRepository(PermissionEntity)
      .find();
    expect(
      permissions
        .filter((p) => p.resource === 'project-preparation')
        .map((p) => [p.action, p.scope])
        .sort(),
    ).toEqual([
      ['approve', 'ORGANIZATION'],
      ['edit', 'ORGANIZATION'],
      ['export', 'ORGANIZATION'],
      ['read', 'ORGANIZATION'],
    ]);
  });
  it('creates, lists and reads model versions, clones and archives without deleting history', async () => {
    const original = await post(templates, {
      name: 'CRUD modelo',
      kind: 'client_checklist',
      questions: [q('identity')],
    });
    const id = original.body.id as number;
    await patch(`${templates}/${id}`, {
      name: 'CRUD modelo v2',
      questions: [q('identity', { label: 'Novo texto' })],
      expected_version: 1,
    });
    const old = await get(`${templates}/${id}/versions/1`);
    expect(old.body.questions[0].label).toBe('identity');
    const clone = await post(`${templates}/${id}/clone`);
    expect(clone.body.current_version).toBe(1);
    expect(clone.body.organization_id).toBe(1);
    await request(app.getHttpServer())
      .delete(`${templates}/${id}`)
      .set(auth())
      .send({ revision: 2 })
      .expect(200);
    const archived = await get(`${templates}/${id}`);
    expect(archived.body.archived_at).toBeTruthy();
    expect(archived.body.versions).toHaveLength(2);
    expect(
      (await get(templates)).body.items.some(
        (item: { id: number }) => item.id === id,
      ),
    ).toBe(true);
    await post(base(), { template_id: id, title: 'Bloqueada' }, admin, 409);
    await patch(
      `${templates}/${id}`,
      { name: 'Não pode', questions: [q('identity')], expected_version: 2 },
      admin,
      409,
    );
  });
  it('rejects concurrent/stale template updates and type changes of stable IDs', async () => {
    const item = await post(templates, {
      name: 'Versões',
      kind: 'kickoff',
      questions: [q('stable')],
    });
    const id = item.body.id as number;
    await patch(`${templates}/${id}`, {
      name: 'v2',
      questions: [q('stable')],
      expected_version: 1,
    });
    await patch(
      `${templates}/${id}`,
      { name: 'stale', questions: [q('stable')], expected_version: 1 },
      admin,
      409,
    );
    await patch(
      `${templates}/${id}`,
      {
        name: 'tipo',
        questions: [q('stable', { type: 'number' })],
        expected_version: 2,
      },
      admin,
      400,
    );
  });
  it.each([
    [q('hidden-required', { visible: false, required: true })],
    [q('duplicate'), q('duplicate')],
    [
      q('cycle-aa', {
        enabled_when: [{ question_id: 'cycle-bb', operator: 'answered' }],
      }),
      q('cycle-bb', {
        enabled_when: [{ question_id: 'cycle-aa', operator: 'answered' }],
      }),
    ],
    [
      q('unknown', {
        enabled_when: [
          { question_id: 'missing', operator: 'equals', value: true },
        ],
      }),
    ],
    [
      q('boolean-aa', { type: 'boolean' }),
      q('boolean-bb', {
        enabled_when: [
          { question_id: 'boolean-aa', operator: 'equals', value: 'SIM' },
        ],
      }),
    ],
  ])('rejects invalid template definitions %#', async (...definition) => {
    await post(
      templates,
      { name: 'Inválido', kind: 'kickoff', questions: definition },
      admin,
      400,
    );
  });
  it('creates independent kickoff and client-checklist instances without sharing project answers', async () => {
    const a = await create();
    const b = await create(template, secondProject);
    const client = await post(templates, {
      name: 'Cliente separado',
      kind: 'client_checklist',
      questions: [q('flag', { type: 'boolean' })],
    });
    const c = await create(client.body.id as number);
    await patch(`${base()}/${a.id}/answers`, {
      revision: 1,
      answers: [answer('flag', false)],
    });
    expect(
      (await get(`/api/v1/projects/${secondProject}/preparations/${b.id}`)).body
        .answers[0].state,
    ).toBe('pending');
    const independent = await get(`${base()}/${c.id}`);
    expect(independent.body.kind).toBe('client_checklist');
    expect(independent.body.answers[0].state).toBe('pending');
    expect((await get(`${base()}/${a.id}`)).body.scheduled_date).toBe(
      '2028-02-29',
    );
  });
  it('keeps immutable snapshots and answers after model text, order and visibility change', async () => {
    const model = await post(templates, {
      name: 'Histórico original',
      kind: 'kickoff',
      questions: [q('original', { label: 'Texto original' })],
    });
    const id = model.body.id as number;
    const instance = await create(id);
    await patch(`${base()}/${instance.id}/answers`, {
      revision: 1,
      answers: [answer('original', 'Resposta histórica')],
    });
    await patch(`${templates}/${id}`, {
      name: 'Modelo alterado',
      expected_version: 1,
      questions: [
        q('other'),
        q('original', { label: 'Texto diferente', visible: false, order: 2 }),
      ],
    });
    const old = await get(`${base()}/${instance.id}`);
    expect(old.body.snapshot.name).toBe('Histórico original');
    expect(old.body.snapshot.version).toBe(1);
    expect(old.body.snapshot.questions[0].label).toBe('Texto original');
    expect(old.body.answers[0].value).toBe('Resposta histórica');
    const newer = await create(id);
    expect((await get(`${base()}/${newer.id}`)).body.snapshot.version).toBe(2);
  });
  it('enforces enablement on direct API calls and retains inactive historical values', async () => {
    const item = await create();
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 1, answers: [answer('details', 'Não habilitada')] },
      admin,
      400,
    );
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 1, answers: [answer('hidden', 'Oculta')] },
      admin,
      400,
    );
    const enabled = await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [answer('flag', true), answer('details', 'Valor preservado')],
    });
    expect(
      enabled.body.answers.find(
        (a: { question_id: string }) => a.question_id === 'details',
      ).applicable,
    ).toBe(true);
    const disabled = await patch(`${base()}/${item.id}/answers`, {
      revision: 2,
      answers: [answer('flag', false)],
    });
    const detail = disabled.body.answers.find(
      (a: { question_id: string }) => a.question_id === 'details',
    );
    expect(detail.applicable).toBe(false);
    expect(detail.value).toBe('Valor preservado');
    expect(disabled.body.progress.conditionally_disabled).toBe(1);
    expect(disabled.body.progress.hidden).toBe(1);
  });
  it('distinguishes pending, explicit N/A and completion, and validates mandatory approval', async () => {
    const item = await create();
    await post(`${base()}/${item.id}/approve`, { revision: 1 }, admin, 409);
    await patch(
      `${base()}/${item.id}/answers`,
      {
        revision: 1,
        answers: [answer('flag', null, 'not_applicable', 'Não permitido')],
      },
      admin,
      400,
    );
    await patch(
      `${base()}/${item.id}/answers`,
      {
        revision: 1,
        answers: [
          answer('flag', true),
          answer('details', null, 'not_applicable'),
        ],
      },
      admin,
      400,
    );
    const saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [
        answer('flag', true),
        answer('details', null, 'not_applicable', 'Fora do escopo acordado'),
      ],
    });
    expect(saved.body.progress).toMatchObject({
      total: 5,
      completed: 1,
      not_applicable: 1,
      pending: 3,
      percent: 40,
      missing_required: [],
    });
    await post(`${base()}/${item.id}/approve`, { revision: 2 }, admin, 200);
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 3, answers: [answer('flag', false)] },
      admin,
      409,
    );
    // Reabrir exige motivo (registrado no histórico).
    await post(`${base()}/${item.id}/reopen`, { revision: 3 }, admin, 400);
    await post(
      `${base()}/${item.id}/reopen`,
      { revision: 3, reason: 'Cliente pediu ajuste' },
      admin,
      200,
    );
    const pending = await patch(`${base()}/${item.id}/answers`, {
      revision: 4,
      answers: [answer('details', null, 'pending')],
    });
    expect(pending.body.progress.missing_required).toEqual(['details']);
  });
  it('rejects unknown IDs, duplicate answers, invalid typed values, sequence length and stale revisions atomically', async () => {
    const item = await create();
    for (const answers of [
      [answer('missing', 'x')],
      [answer('flag', true), answer('flag', false)],
      [answer('flag', 'SIM')],
      [answer('quantity', 3), answer('sequence', { start: 8, end: 4 })],
      [answer('quantity', 3), answer('sequence', { start: 1, end: 4 })],
    ])
      await patch(
        `${base()}/${item.id}/answers`,
        { revision: 1, answers },
        admin,
        400,
      );
    const saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [
        answer('quantity', 3),
        answer('sequence', { start: 8, end: 10 }),
      ],
    });
    expect(saved.body.revision).toBe(2);
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 1, answers: [answer('quantity', 4)] },
      admin,
      409,
    );
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 2, answers: [answer('quantity', 4)] },
      admin,
      400,
    );
    expect((await get(`${base()}/${item.id}`)).body.revision).toBe(2);
  });
  it('validates responsible users and civil dates and persists metadata with audit actor/date', async () => {
    const item = await create();
    const context = await get(`${base()}/context`);
    const owner = context.body.responsible_users[0].id as number;
    const foreign = await app
      .get(DataSource)
      .getRepository(UserEntity)
      .findOneByOrFail({ login: 'platform.admin' });
    await patch(
      `${base()}/${item.id}`,
      { revision: 1, responsible_user_id: foreign.id },
      admin,
      400,
    );
    await patch(
      `${base()}/${item.id}`,
      { revision: 1, due_date: '2026-02-30' },
      admin,
      400,
    );
    await patch(
      `${base()}/${item.id}`,
      { revision: 1, title: null },
      admin,
      400,
    );
    await patch(`${base()}/${item.id}`, {
      revision: 1,
      title: 'Nome atualizado',
      responsible_user_id: owner,
      scheduled_date: '2028-02-29',
      due_date: '2028-03-31',
      notes: 'Notas persistidas',
    });
    const result = await get(`${base()}/${item.id}`);
    expect(result.body).toMatchObject({
      title: 'Nome atualizado',
      responsible_user_id: owner,
      scheduled_date: '2028-02-29',
      due_date: '2028-03-31',
      notes: 'Notas persistidas',
    });
    const history = await get(`${base()}/${item.id}/history`);
    expect(
      history.body.items.some(
        (row: {
          operation: string;
          performed_by_id: number;
          created_at: string;
        }) =>
          row.operation === 'INSTANCE_UPDATED' &&
          row.performed_by_id === owner &&
          Boolean(row.created_at),
      ),
    ).toBe(true);
  });
  it('marca "Realizado" independente da resposta, com autor, e mantém quando omitido', async () => {
    const item = await create();
    // Realizado sem resposta (item tratado sem valor), como no sistema anterior.
    let saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [{ ...answer('flag', null, 'pending'), realized: true }],
    });
    let flag = saved.body.answers.find(
      (a: { question_id: string }) => a.question_id === 'flag',
    );
    expect(flag).toMatchObject({ state: 'pending', realized: true });
    expect(flag.realized_at).toBeTruthy();
    expect(saved.body.progress.realized).toBe(1);
    // Responder sem enviar "realized" não desmarca.
    saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 2,
      answers: [answer('flag', true)],
    });
    flag = saved.body.answers.find(
      (a: { question_id: string }) => a.question_id === 'flag',
    );
    expect(flag).toMatchObject({
      state: 'completed',
      value: true,
      realized: true,
    });
    // Desmarcar limpa autor e data.
    saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 3,
      answers: [{ ...answer('flag', true), realized: false }],
    });
    flag = saved.body.answers.find(
      (a: { question_id: string }) => a.question_id === 'flag',
    );
    expect(flag).toMatchObject({ realized: false, realized_at: null });
    expect(saved.body.progress.realized).toBe(0);
  });
  it('archives instances without losing answers or audit records', async () => {
    const item = await create();
    await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [answer('flag', false)],
    });
    await request(app.getHttpServer())
      .delete(`${base()}/${item.id}`)
      .set(auth())
      .send({ revision: 2 })
      .expect(400);
    await request(app.getHttpServer())
      .delete(`${base()}/${item.id}`)
      .set(auth())
      .send({ revision: 2, reason: 'Criado por engano' })
      .expect(200);
    const archived = await get(`${base()}/${item.id}`);
    expect(archived.body.status).toBe('archived');
    expect(archived.body.answers[0].value).toBe(false);
    await patch(
      `${base()}/${item.id}`,
      { revision: 3, title: 'Bloqueada' },
      admin,
      409,
    );
    expect(
      (await get(`${base()}/${item.id}/history`)).body.items.length,
    ).toBeGreaterThanOrEqual(3);
  });
  it('reuses linked units and computes reproducible participation, rejecting foreign and unlinked units', async () => {
    const first = await post('/api/v1/companies/1/units', {
      name: 'Unidade Alfa',
      address: 'Rua Alfa',
      city: 'Belo Horizonte',
      state: 'MG',
    });
    const second = await post('/api/v1/companies/1/units', {
      name: 'Unidade Beta',
    });
    const unlinked = await post('/api/v1/companies/1/units', {
      name: 'Unidade sem vínculo',
    });
    for (const id of [first.body.id, second.body.id])
      await post(`/api/v1/projects/${project}/units`, { company_unit_id: id });
    const item = await create();
    for (const value of [
      [{ unit_id: unlinked.body.id, quantity: 1 }],
      [{ unit_id: 999999, quantity: 1 }],
      [{ unit_id: first.body.id, quantity: -1 }],
      [
        { unit_id: first.body.id, quantity: 1 },
        { unit_id: first.body.id, quantity: 2 },
      ],
    ])
      await patch(
        `${base()}/${item.id}/answers`,
        { revision: 1, answers: [answer('units', value)] },
        admin,
        400,
      );
    const saved = await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [
        answer('units', [
          { unit_id: first.body.id, quantity: 3 },
          { unit_id: second.body.id, quantity: 7 },
        ]),
      ],
    });
    expect(
      saved.body.answers
        .find((a: { question_id: string }) => a.question_id === 'units')
        .allocations.map(
          (a: { participation_percent: number }) => a.participation_percent,
        ),
    ).toEqual([30, 70]);
    const context = await get(`${base()}/context`);
    expect(context.body.units).toHaveLength(2);
    const other = await create(template, secondProject);
    await patch(
      `/api/v1/projects/${secondProject}/preparations/${other.id}/answers`,
      {
        revision: 1,
        answers: [answer('units', [{ unit_id: first.body.id, quantity: 3 }])],
      },
      admin,
      400,
    );
  });
  it('blocks unauthenticated, read-only, edit-without-approval and missing-catalog access', async () => {
    const item = await create();
    await request(app.getHttpServer()).get(base()).expect(401);
    await grant([]);
    await get(base(), user, 403);
    await grant(['project-preparation:read']);
    await get(base(), user);
    await post(base(), { template_id: template, title: 'Negada' }, user, 403);
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 1, answers: [answer('flag', false)] },
      user,
      403,
    );
    await grant(['project-preparation:read', 'project-preparation:edit']);
    await patch(
      `${base()}/${item.id}/answers`,
      { revision: 1, answers: [answer('flag', false)] },
      user,
    );
    await post(`${base()}/${item.id}/approve`, { revision: 2 }, user, 403);
    await grant(['project-preparation:read', 'project-preparation:approve']);
    await post(`${base()}/${item.id}/approve`, { revision: 2 }, user, 200);
    const repo = app.get(DataSource).getRepository(PermissionEntity);
    const permission = await repo.findOneByOrFail({
      key: 'project-preparation:read',
    });
    await app
      .get(DataSource)
      .getRepository(RolePermissionEntity)
      .delete({ permissionId: permission.id });
    await repo.delete(permission.id);
    await get(base(), admin, 403);
    await get(base(), platform, 403);
    await repo.save(permission);
  });
  it('prevents cross-organization reads, edits, clones, histories, communication and project ID substitution', async () => {
    await grant(['project-preparation:read', 'project-preparation:edit']);
    const otherTemplates = `/api/v1/organizations/${otherOrg}/preparation-templates`;
    const otherModel = await post(
      otherTemplates,
      { name: 'Modelo B privado', kind: 'kickoff', questions: [q('private')] },
      platform,
    );
    const otherTemplate = otherModel.body.id as number;
    const foreign = await post(
      `/api/v1/projects/${otherProject}/preparations`,
      { template_id: otherTemplate, title: 'Preparação B privada' },
      platform,
    );
    const id = foreign.body.id as number;
    await get(base(), user);
    for (const suffix of [
      '',
      '/context',
      `/${id}`,
      `/${id}/history`,
      `/${id}/communication`,
    ])
      await get(
        `/api/v1/projects/${otherProject}/preparations${suffix}`,
        user,
        403,
      );
    await patch(
      `/api/v1/projects/${otherProject}/preparations/${id}/answers`,
      { revision: 1, answers: [answer('private', 'Invasão')] },
      user,
      403,
    );
    await get(`${base()}/${id}`, user, 404);
    await post(`${otherTemplates}/${otherTemplate}/clone`, {}, user, 403);
    for (const suffix of [
      '',
      '/context',
      `/${id}`,
      `/${id}/history`,
      `/${id}/communication`,
    ])
      await get(
        `/api/v1/projects/${otherProject}/preparations${suffix}`,
        admin,
        403,
      );
    await patch(
      `/api/v1/projects/${otherProject}/preparations/${id}`,
      { revision: 1, title: 'Invasão' },
      admin,
      403,
    );
    await get(otherTemplates, admin, 403);
    await post(`${otherTemplates}/${otherTemplate}/clone`, {}, admin, 403);
    await get(`${templates}/${otherTemplate}`, admin, 404);
    await post(`${templates}/${otherTemplate}/clone`, {}, admin, 404);
    await post(
      base(),
      { template_id: otherTemplate, title: 'Escopo errado' },
      admin,
      404,
    );
    await get(`${base()}/${id}`, admin, 404);
    await get(`${base()}/${id}/history`, admin, 404);
    await patch(
      `${base()}/${id}/answers`,
      { revision: 1, answers: [answer('private', 'Invasão')] },
      admin,
      404,
    );
    const own = await create();
    await get(
      `/api/v1/projects/${secondProject}/preparations/${own.id}`,
      admin,
      404,
    );
  });
  it('previews authorized project text without disabled answers, foreign data or any delivery claim', async () => {
    const item = await create();
    await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [
        answer('flag', true),
        answer('details', 'Detalhe depois desabilitado'),
      ],
    });
    await patch(`${base()}/${item.id}/answers`, {
      revision: 2,
      answers: [answer('flag', false)],
    });
    for (const channel of ['email', 'guidance']) {
      const preview = await get(
        `${base()}/${item.id}/communication?channel=${channel}`,
      );
      expect(preview.body).toMatchObject({
        channel,
        recipient: null,
        delivery_status: 'preview_only',
      });
      expect(preview.body.body).toContain('Preparação A');
      expect(preview.body.body).not.toContain('Detalhe depois desabilitado');
      expect(preview.body.body).not.toContain('B privada');
      expect(preview.body.body).toContain('não foi enviada');
    }
    const history = await get(`${base()}/${item.id}/history`);
    expect(
      history.body.items.filter(
        (row: { operation: string }) =>
          row.operation === 'COMMUNICATION_PREVIEW',
      ),
    ).toHaveLength(2);
  });
  it('exports the visible items as xlsx with its own permission and audit', async () => {
    const item = await create();
    await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [
        answer('flag', true, 'completed', 'Observação exportada'),
        answer('details', '=HYPERLINK("http://x")'),
      ],
    });
    const file = await request(app.getHttpServer())
      .get(`${base()}/${item.id}/export`)
      .set(auth())
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.headers['content-type']).toContain('spreadsheetml');
    expect(file.headers['content-disposition']).toContain(
      'kick-off-preparacao-sintetica.xlsx',
    );
    const sheet = XLSX.read(file.body as Buffer).Sheets['Kick-off'];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    const flat = JSON.stringify(rows);
    expect(flat).toContain('Observação exportada');
    // Fórmulas vindas de respostas não são executadas pela planilha.
    expect(flat).toContain("'=HYPERLINK");
    // Item oculto no modelo não sai.
    expect(rows.some((row) => row[2] === 'hidden')).toBe(false);
    const history = await get(`${base()}/${item.id}/history`);
    expect(
      history.body.items.some(
        (row: { operation: string }) => row.operation === 'EXPORTED',
      ),
    ).toBe(true);
    // Leitura sem a permissão de exportar: recusado.
    await grant(['project-preparation:read']);
    await get(`${base()}/${item.id}/export`, user, 403);
    await grant(['project-preparation:read', 'project-preparation:export']);
    await get(`${base()}/${item.id}/export`, user, 200);
  });
  it('creates the kick-off once when the project is activated, with the latest kick-off model', async () => {
    const latest = (
      await post(templates, {
        name: 'Modelo mais recente',
        kind: 'kickoff',
        questions: questions(),
      })
    ).body.id as number;
    const fresh = (
      await post('/api/v1/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Projeto ativado',
      })
    ).body.id as number;
    const list = async () =>
      (await get(`/api/v1/projects/${fresh}/preparations`)).body
        .items as Array<{
        id: number;
        kind: string;
        status: string;
        title: string;
        template_version_id: number;
      }>;
    expect(await list()).toHaveLength(0);
    await post(`/api/v1/projects/${fresh}/activate`, {}, admin, 200);
    const created = await list();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ kind: 'kickoff', status: 'draft' });
    const detail = await get(
      `/api/v1/projects/${fresh}/preparations/${created[0].id}`,
    );
    expect(detail.body.snapshot.name).toBe('Modelo mais recente');
    const history = await get(
      `/api/v1/projects/${fresh}/preparations/${created[0].id}/history`,
    );
    expect(
      history.body.items.find(
        (row: { operation: string }) => row.operation === 'INSTANCE_CREATED',
      ).changes.origin,
    ).toBe('project_activation');
    // Idempotente: inativar e reativar não criam outro.
    await post(`/api/v1/projects/${fresh}/deactivate`, {}, admin, 200);
    await post(`/api/v1/projects/${fresh}/reactivate`, {}, admin, 200);
    expect(await list()).toHaveLength(1);
    // Sem kick-off ativo (excluído), a reativação cria um novo.
    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${fresh}/preparations/${created[0].id}`)
      .set(auth())
      .send({ revision: detail.body.revision, reason: 'Criado por engano' })
      .expect(200);
    await post(`/api/v1/projects/${fresh}/deactivate`, {}, admin, 200);
    await post(`/api/v1/projects/${fresh}/reactivate`, {}, admin, 200);
    expect(
      (await list()).filter((item) => item.status !== 'archived'),
    ).toHaveLength(1);
    // Limpeza: arquiva o modelo criado aqui.
    await request(app.getHttpServer())
      .delete(`${templates}/${latest}`)
      .set(auth())
      .send({ revision: 1 })
      .expect(200);
  });
  it('counts open kick-offs only of the user organization and of operating projects', async () => {
    const before = (await get('/api/v1/project-preparations/open-summary')).body
      .open as number;
    const item = await create();
    expect(
      (await get('/api/v1/project-preparations/open-summary')).body.open,
    ).toBe(before + 1);
    await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [answer('flag', false)],
    });
    await post(`${base()}/${item.id}/approve`, { revision: 2 }, admin, 200);
    expect(
      (await get('/api/v1/project-preparations/open-summary')).body.open,
    ).toBe(before);
  });
  it('generates the client e-mail from the model, saves edits with their own version, warns when stale and restores', async () => {
    const emailTemplate = (
      await post(templates, {
        name: 'Modelo com e-mail',
        kind: 'kickoff',
        questions: questions(),
        email: {
          subject: 'Kick-off {client}',
          header: [{ lines: [{ text: 'Prezados, {greeting}.' }] }],
          topics: [
            {
              title: 'Quantidade',
              inline: true,
              empty: '—',
              lines: [{ text: '{q:quantity} bens' }],
            },
            {
              lines: [
                {
                  text: 'Detalhes: {q:details}',
                  when: [
                    { question_id: 'flag', operator: 'equals', value: true },
                  ],
                },
              ],
            },
          ],
          footer: [],
          pending_title: 'PENDÊNCIAS:',
          pendings: [
            {
              text: 'Base – {deadline} - ({client})',
              unless_realized: 'flag',
            },
          ],
        },
      })
    ).body as { id: number; email: unknown };
    expect(emailTemplate.email).toBeTruthy();
    // Marcador desconhecido é recusado pelo servidor.
    await post(
      templates,
      {
        name: 'Modelo inválido',
        kind: 'kickoff',
        questions: questions(),
        email: {
          subject: '{senha}',
          header: [],
          topics: [],
          footer: [],
          pending_title: 'P',
          pendings: [],
        },
      },
      admin,
      400,
    );
    // Modelo sem e-mail: a tela própria não se aplica.
    const plain = await create();
    await get(`${base()}/${plain.id}/email`, admin, 409);

    const item = await create(emailTemplate.id);
    await patch(`${base()}/${item.id}/answers`, {
      revision: 1,
      answers: [answer('quantity', 1500)],
    });
    let email = await get(`${base()}/${item.id}/email`);
    expect(email.body).toMatchObject({
      subject: 'Kick-off PREPARAÇÃO SINTÉTICA',
      edited: false,
      stale: false,
      revision: 2,
      email_version: 0,
      pendings: 1,
    });
    // Prazo: primeira sexta depois da data da reunião (29/02/2028 → 03/03).
    expect(email.body.text).toContain('01- Quantidade: 1.500 bens');
    expect(email.body.text).toContain(
      'PENDÊNCIAS:\n\n01- Base – 03/03 - (PREPARAÇÃO SINTÉTICA)',
    );
    expect(email.body.text).not.toContain('Detalhes');

    // Edição: concorrência própria do e-mail, sem disputar a revisão das respostas.
    const put = (body: object, status = 200, token = admin) =>
      request(app.getHttpServer())
        .put(`${base()}/${item.id}/email`)
        .set(auth(token))
        .send(body)
        .expect(status);
    email = await put({
      email_version: 0,
      source_revision: 2,
      text: 'Texto revisado com dados pessoais',
    });
    expect(email.body).toMatchObject({
      edited: true,
      stale: false,
      email_version: 1,
      revision: 2,
      text: 'Texto revisado com dados pessoais',
    });
    await put(
      { email_version: 0, source_revision: 2, text: 'Conflitante' },
      409,
    );
    await put({ email_version: 1, source_revision: 99, text: 'x' }, 400);
    await put({ email_version: 1, source_revision: 2, text: '' }, 400);

    // Respostas mudaram depois da edição: aviso de desatualizado.
    await patch(`${base()}/${item.id}/answers`, {
      revision: 2,
      answers: [{ ...answer('flag', true), realized: true }],
    });
    email = await get(`${base()}/${item.id}/email`);
    expect(email.body).toMatchObject({ edited: true, stale: true });
    expect(email.body.original).not.toContain('PENDÊNCIAS');
    // Editar um texto desatualizado não o torna atual.
    email = await put({
      email_version: 1,
      source_revision: 3,
      text: 'Ainda antigo',
    });
    expect(email.body.stale).toBe(true);

    // Restaurar descarta a edição e volta ao gerado com as respostas atuais.
    const restored = await request(app.getHttpServer())
      .delete(`${base()}/${item.id}/email`)
      .set(auth())
      .send({ email_version: 2 })
      .expect(200);
    expect(restored.body).toMatchObject({
      edited: false,
      stale: false,
      email_version: 3,
    });
    expect(restored.body.text).toBe(restored.body.original);
    await request(app.getHttpServer())
      .delete(`${base()}/${item.id}/email`)
      .set(auth())
      .send({ email_version: 3 })
      .expect(409);

    // Histórico sem o texto do e-mail (dados pessoais).
    const history = await get(`${base()}/${item.id}/history`);
    const operations = history.body.items.map(
      (row: { operation: string }) => row.operation,
    );
    expect(operations).toEqual(
      expect.arrayContaining([
        'EMAIL_GENERATED',
        'EMAIL_EDITED',
        'EMAIL_RESTORED',
      ]),
    );
    expect(JSON.stringify(history.body)).not.toContain('dados pessoais');

    // Só leitura: gera, mas não edita.
    await grant(['project-preparation:read']);
    await get(`${base()}/${item.id}/email`, user);
    await put({ email_version: 3, source_revision: 3, text: 'x' }, 403, user);
    // Projeto de outra organização na URL: recusado.
    await get(
      `/api/v1/projects/${otherProject}/preparations/${item.id}/email`,
      user,
      403,
    );
  });
  it.each([
    ProjectStatus.FINISHED,
    ProjectStatus.ARCHIVED,
    ProjectStatus.INACTIVE,
    ProjectStatus.CANCELLED,
  ])(
    'preserves existing project mutation policy for %s, retaining read/history access',
    async (status) => {
      const closedProject = (
        await post('/api/v1/projects', {
          organization_id: 1,
          company_id: 1,
          name: `Projeto ${status}`,
        })
      ).body.id as number;
      const item = await create(template, closedProject);
      await app
        .get(DataSource)
        .getRepository(ProjectEntity)
        .update(closedProject, { status });
      const closedBase = `/api/v1/projects/${closedProject}/preparations`;
      await get(`${closedBase}/${item.id}`);
      await get(`${closedBase}/${item.id}/history`);
      const denied = await post(
        closedBase,
        { template_id: template, title: 'Bloqueada' },
        admin,
        409,
      );
      expect(denied.body.code).toBe('PROJECT_STATUS_BLOCKS_OPERATION');
      await patch(
        `${closedBase}/${item.id}`,
        { revision: 1, title: 'Bloqueada' },
        admin,
        409,
      );
      await patch(
        `${closedBase}/${item.id}/answers`,
        { revision: 1, answers: [answer('flag', false)] },
        admin,
        409,
      );
      await post(
        `${closedBase}/${item.id}/approve`,
        { revision: 1 },
        admin,
        409,
      );
    },
  );
  it('lista geral: kick-offs de todos os projetos da organização, com busca sem acento, situação e progresso', async () => {
    await grant(['project-preparation:read']);
    const open = (
      await post(`/api/v1/projects/${secondProject}/preparations`, {
        template_id: template,
        title: 'São Lourenço Indústria',
      })
    ).body as { id: number };
    const done = (
      await post(`/api/v1/projects/${project}/preparations`, {
        template_id: template,
        title: 'Lourenço Concluído',
      })
    ).body as { id: number };
    await patch(`${base()}/${done.id}/answers`, {
      revision: 1,
      answers: [{ ...answer('flag', false), realized: true }],
    });
    await post(`${base()}/${done.id}/approve`, { revision: 2 }, admin, 200);
    const foreignModel = await post(
      `/api/v1/organizations/${otherOrg}/preparation-templates`,
      { name: 'Modelo B lista', kind: 'kickoff', questions: [q('private')] },
      platform,
    );
    await post(
      `/api/v1/projects/${otherProject}/preparations`,
      { template_id: foreignModel.body.id as number, title: 'Lourenço da B' },
      platform,
    );
    const list = async (query: string, token = admin) =>
      (await get(`/api/v1/project-preparations?${query}`, token)).body as {
        items: Array<{
          id: number;
          title: string;
          project_id: number;
          project_name: string;
          status: string;
          progress: { realized: number; total: number };
        }>;
        total: number;
      };
    // Busca sem acento e sem maiúsculas; outra organização nunca aparece.
    const found = await list('search=LOURENCO');
    expect(found.items.map((item) => item.id)).toEqual([open.id, done.id]);
    expect(found.items[0]).toMatchObject({
      title: 'São Lourenço Indústria',
      project_id: secondProject,
      project_name: 'Preparação A2',
      status: 'draft',
    });
    expect(found.items[1].progress).toMatchObject({ realized: 1 });
    // Também pelo nome do projeto.
    expect(
      (await list('search=preparacao a2')).items.some((i) => i.id === open.id),
    ).toBe(true);
    expect((await list('search=lourenco&status=approved')).items).toEqual([
      expect.objectContaining({ id: done.id }),
    ]);
    expect(
      (await list('search=lourenco&status=open')).items.map((i) => i.id),
    ).toEqual([open.id]);
    expect((await list('search=lourenco&page_size=1&page=2')).items).toEqual([
      expect.objectContaining({ id: done.id }),
    ]);
    // Usuário da organização com leitura vê a mesma lista; sem leitura, 403.
    expect((await list('search=lourenco', user)).total).toBe(2);
    await grant([]);
    await get('/api/v1/project-preparations', user, 403);
    // Plataforma: só com a organização escolhida.
    expect((await list('search=lourenco', platform)).items).toEqual([]);
    expect(
      (await list(`search=lourenco&organization_id=${otherOrg}`, platform))
        .items,
    ).toEqual([expect.objectContaining({ title: 'Lourenço da B' })]);
    await get(
      `/api/v1/project-preparations?organization_id=${otherOrg}`,
      admin,
      403,
    );
  });
  it('mensagem ao técnico: gera com Parâmetros financeiros, avisa faltantes, edita, restaura e usa o modelo atual em kick-off antigo', async () => {
    await grant(['project-preparation:read', 'project-preparation:edit']);
    const guidance = {
      subject: 'Mensagem {client}',
      compact: true,
      header: [{ lines: [{ text: 'TÉCNICO' }] }],
      topics: [
        {
          title: 'Itens',
          inline: true,
          empty: '—',
          lines: [{ text: '{q:quantity}' }],
        },
        {
          title: 'Valor',
          inline: true,
          empty: 'a definir',
          lines: [{ text: 'R$ {daily_rate}' }],
        },
      ],
      footer: [],
      pending_title: 'ORIENTAÇÕES BÁSICAS',
      pendings: [{ text: 'Fim de semana: R$ {weekend_rate}.' }],
    };
    // Kick-off criado antes de o modelo ter mensagem: 409 até o modelo ganhar uma.
    const model = (
      await post(templates, {
        name: 'Modelo mensagem',
        kind: 'kickoff',
        questions: questions(),
      })
    ).body as { id: number; current_version: number };
    const old = (
      await post(base(), { template_id: model.id, title: 'Cliente Mensagem' })
    ).body as { id: number };
    await get(`${base()}/${old.id}/guidance`, admin, 409);
    await patch(`${templates}/${model.id}`, {
      name: 'Modelo mensagem',
      questions: questions(),
      guidance,
      expected_version: model.current_version,
    });
    await patch(`${base()}/${old.id}/answers`, {
      revision: 1,
      answers: [answer('quantity', 1500)],
    });
    let view = await get(`${base()}/${old.id}/guidance`);
    expect(view.body.text).toContain('01- Itens: 1.500');
    // Só os parâmetros que o modelo usa (este não tem {payment:}).
    expect(view.body.missing_settings).toEqual([
      'default_daily_rate',
      'weekend_daily_rate',
    ]);
    // Parâmetros sem os campos novos (versão antiga): a diária entra, o fim de semana não.
    const defaults = (await get('/api/v1/finance-settings/defaults'))
      .body as Record<string, unknown>;
    const {
      weekend_daily_rate: _w,
      technician_payment_days: _d,
      ...older
    } = defaults;
    void _w;
    void _d;
    await post('/api/v1/finance-settings', {
      valid_from: '2020-01-01',
      reason: 'Parâmetros do teste',
      values: older,
    });
    view = await get(`${base()}/${old.id}/guidance`);
    expect(view.body.text).toContain('02- Valor: R$ 185,00');
    expect(view.body.text).not.toContain('Fim de semana');
    expect(view.body.missing_settings).toEqual(['weekend_daily_rate']);
    await post('/api/v1/finance-settings', {
      valid_from: '2020-02-01',
      reason: 'Diária de fim de semana',
      values: { ...defaults, weekend_daily_rate: '210.00' },
    });
    view = await get(`${base()}/${old.id}/guidance`);
    expect(view.body.text).toContain('01- Fim de semana: R$ 210,00.');
    expect(view.body.missing_settings).toEqual([]);

    // Edição com concorrência própria; aviso quando as respostas mudam; restaurar.
    const put = (body: object, status = 200) =>
      request(app.getHttpServer())
        .put(`${base()}/${old.id}/guidance`)
        .set(auth())
        .send(body)
        .expect(status);
    view = await put({
      version: 0,
      source_revision: 2,
      text: 'Texto do técnico',
    });
    expect(view.body).toMatchObject({
      edited: true,
      stale: false,
      version: 1,
      text: 'Texto do técnico',
    });
    await put({ version: 0, source_revision: 2, text: 'Conflitante' }, 409);
    await patch(`${base()}/${old.id}/answers`, {
      revision: 2,
      answers: [answer('quantity', 10)],
    });
    view = await get(`${base()}/${old.id}/guidance`);
    expect(view.body).toMatchObject({ edited: true, stale: true });
    const restored = await request(app.getHttpServer())
      .delete(`${base()}/${old.id}/guidance`)
      .set(auth())
      .send({ version: 1 })
      .expect(200);
    expect(restored.body).toMatchObject({ edited: false, version: 2 });
    expect(restored.body.text).toContain('01- Itens: 10');

    // Só leitura gera; editar exige permissão. Histórico sem o texto (dados pessoais).
    await grant(['project-preparation:read']);
    await get(`${base()}/${old.id}/guidance`, user);
    await request(app.getHttpServer())
      .put(`${base()}/${old.id}/guidance`)
      .set(auth(user))
      .send({ version: 2, source_revision: 3, text: 'x' })
      .expect(403);
    const history = await get(`${base()}/${old.id}/history`);
    expect(JSON.stringify(history.body)).not.toContain('Texto do técnico');
    expect(
      history.body.items.map((row: { operation: string }) => row.operation),
    ).toEqual(
      expect.arrayContaining([
        'GUIDANCE_GENERATED',
        'GUIDANCE_EDITED',
        'GUIDANCE_RESTORED',
      ]),
    );
  });
  it('mensagem do grupo: canal próprio, com edição separada da mensagem ao técnico', async () => {
    await grant(['project-preparation:read', 'project-preparation:edit']);
    const model = (
      await post(templates, {
        name: 'Modelo grupo',
        kind: 'kickoff',
        questions: questions(),
        guidance: {
          subject: 'Técnico',
          header: [],
          topics: [{ lines: [{ text: 'Técnico {client}' }] }],
          footer: [],
          pending_title: 'P',
          pendings: [],
        },
      })
    ).body as { id: number; current_version: number; group_message: unknown };
    expect(model.group_message).toBeNull();
    const item = (
      await post(base(), { template_id: model.id, title: 'Cliente Grupo' })
    ).body as { id: number };
    const url = `${base()}/${item.id}/group-message`;
    await get(url, admin, 409);
    // A versão nova do modelo mantém a mensagem ao técnico e acrescenta a do grupo.
    const updated = await patch(`${templates}/${model.id}`, {
      name: 'Modelo grupo',
      questions: questions(),
      group_message: {
        subject: 'Grupo',
        compact: true,
        header: [{ lines: [{ text: '*DESCRIÇÃO DO GRUPO*' }] }],
        topics: [
          { title: 'Empresa', inline: true, lines: [{ text: '{client}' }] },
          {
            title: 'Itens',
            inline: true,
            empty: 'XX',
            lines: [{ text: '{q:quantity}' }],
          },
        ],
        footer: [
          { lines: [{ text: '\n*PRIMEIRA MENSAGEM*' }] },
          { lines: [{ text: '01- Foto individual' }] },
        ],
        pending_title: '—',
        pendings: [],
      },
      expected_version: model.current_version,
    });
    expect(updated.body.guidance).toBeTruthy();
    let view = await get(url);
    expect(view.body.text).toBe(
      [
        '*DESCRIÇÃO DO GRUPO*',
        '',
        '01- Empresa: CLIENTE GRUPO',
        '02- Itens: XX',
        '',
        '',
        '*PRIMEIRA MENSAGEM*',
        '01- Foto individual',
      ].join('\n'),
    );
    expect(view.body.missing_settings).toEqual([]);
    view = await request(app.getHttpServer())
      .put(url)
      .set(auth())
      .send({ version: 0, source_revision: 1, text: 'Grupo editado' })
      .expect(200);
    expect(view.body).toMatchObject({ edited: true, version: 1 });
    // A mensagem ao técnico não é afetada pela edição do grupo.
    const tech = await get(`${base()}/${item.id}/guidance`);
    expect(tech.body).toMatchObject({ edited: false, version: 0 });
    expect(tech.body.text).toContain('Técnico CLIENTE GRUPO');
    const history = await get(`${base()}/${item.id}/history`);
    expect(
      history.body.items.map((row: { operation: string }) => row.operation),
    ).toEqual(
      expect.arrayContaining([
        'GROUP_MESSAGE_GENERATED',
        'GROUP_MESSAGE_EDITED',
      ]),
    );
  });
  it('editar item na linha: nova versão do modelo, kick-offs em andamento recebem o texto e concluídos não', async () => {
    await grant(['project-preparation:read']);
    const model = (
      await post(templates, {
        name: 'Modelo renomear',
        kind: 'kickoff',
        questions: questions(),
      })
    ).body as { id: number; current_version: number };
    const open = (
      await post(base(), { template_id: model.id, title: 'Em andamento' })
    ).body as { id: number };
    const other = (
      await post(`/api/v1/projects/${secondProject}/preparations`, {
        template_id: model.id,
        title: 'Outro projeto',
      })
    ).body as { id: number };
    const closed = (
      await post(base(), { template_id: model.id, title: 'Concluído' })
    ).body as { id: number };
    await patch(`${base()}/${closed.id}/answers`, {
      revision: 1,
      answers: [answer('flag', false)],
    });
    await post(`${base()}/${closed.id}/approve`, { revision: 2 }, admin, 200);
    const url = `${base()}/${open.id}/questions/quantity/label`;
    const before = await get(url);
    expect(before.body).toMatchObject({
      label: 'quantity',
      original_label: 'quantity',
      template_id: model.id,
      template_version: model.current_version,
    });
    // Sem permissão de edição não lê nem altera.
    await get(url, user, 403);
    await request(app.getHttpServer())
      .put(url)
      .set(auth(user))
      .send({ template_version: model.current_version, label: 'X' })
      .expect(403);
    const renamed = await request(app.getHttpServer())
      .put(url)
      .set(auth())
      .send({
        template_version: model.current_version,
        label: '  Quantidade   de itens ',
      })
      .expect(200);
    expect(renamed.body).toEqual({
      template_version: model.current_version + 1,
      migrated: 2,
      changed: true,
    });
    // Versão lida desatualizada: conflito, nada muda.
    await request(app.getHttpServer())
      .put(url)
      .set(auth())
      .send({ template_version: model.current_version, label: 'Outro texto' })
      .expect(409);
    const label = (instance: {
      body: { snapshot: { questions: { id: string; label: string }[] } };
    }) =>
      instance.body.snapshot.questions.find((x) => x.id === 'quantity')!.label;
    const openNow = await get(`${base()}/${open.id}`);
    expect(label(openNow)).toBe('Quantidade de itens');
    expect(openNow.body.snapshot.version).toBe(model.current_version + 1);
    const otherNow = await get(
      `/api/v1/projects/${secondProject}/preparations/${other.id}`,
    );
    expect(label(otherNow)).toBe('Quantidade de itens');
    const closedNow = await get(`${base()}/${closed.id}`);
    expect(label(closedNow)).toBe('quantity');
    expect(closedNow.body.snapshot.version).toBe(model.current_version);
    const current = await get(`${templates}/${model.id}`);
    expect(current.body.current_version).toBe(model.current_version + 1);
    // O texto original continua disponível para restaurar.
    expect((await get(url)).body).toMatchObject({
      label: 'Quantidade de itens',
      original_label: 'quantity',
    });
    // Mesmo texto: nada publicado.
    const same = await request(app.getHttpServer())
      .put(url)
      .set(auth())
      .send({
        template_version: model.current_version + 1,
        label: 'Quantidade de itens',
      })
      .expect(200);
    expect(same.body).toMatchObject({ changed: false, migrated: 0 });
    // Kick-off concluído não edita itens.
    await request(app.getHttpServer())
      .put(`${base()}/${closed.id}/questions/quantity/label`)
      .set(auth())
      .send({ template_version: model.current_version + 1, label: 'Y' })
      .expect(409);
    const history = await get(`${base()}/${open.id}/history`);
    const row = history.body.items.find(
      (item: { operation: string }) => item.operation === 'QUESTION_RENAMED',
    );
    expect(row.changes).toMatchObject({
      question_id: 'quantity',
      before: 'quantity',
      after: 'Quantidade de itens',
    });
  });
});
