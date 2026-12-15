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
import {
  FieldAudit,
  FieldChecklist,
  FieldCommand,
} from '../../../src/modules/field-coordination/field.entity';
import type { FieldDefinition } from '../../../src/modules/field-coordination/field.policy';

interface OverviewItem {
  project_id: number;
  project_name: string;
  state: string | null;
  year: number | null;
  checklist: {
    id: number;
    status: string;
    revision: number;
    completed_at: string | null;
    done: number;
    total: number;
  } | null;
  highlight: { color: string | null; revision: number };
}
interface Overview {
  items: OverviewItem[];
  total: number;
  kpis: { open_projects: number; in_progress: number; completed: number };
}

const task = (id: string, group: string, order: number) => ({
  id,
  group_id: group,
  title: `Atividade ${id}`,
  order,
  required: false,
  allow_not_applicable: true,
  requires_responsible: false,
  requires_due_date: false,
  requires_notes: false,
  requires_approval: false,
  requires_issue_resolved: false,
});
/** Como o modelo de referência: só a primeira seção conta para o 100%. */
const definition = (): FieldDefinition => ({
  groups: [
    { id: 'coord', title: 'Coordenação', order: 0, required: true },
    { id: 'daily', title: 'Prioridade diária', order: 1, required: false },
  ],
  tasks: [task('a', 'coord', 0), task('b', 'coord', 1), task('c', 'daily', 2)],
});

describe('Pendências - Campo: lista geral, check list automático, conclusão e destaque', () => {
  let app: INestApplication,
    ds: DataSource,
    admin: string,
    platform: string,
    user: string,
    alpha: number,
    beta: number,
    foreign: number;
  const h = (token: string) => ({ Authorization: `Bearer ${token}` });
  const api = () => request(app.getHttpServer());
  const get = (path: string, token = admin) =>
    api()
      .get('/api/v1' + path)
      .set(h(token));
  const post = (path: string, body: object, token = admin) =>
    api()
      .post('/api/v1' + path)
      .set(h(token))
      .send(body);
  const put = (path: string, body: object, token = admin) =>
    api()
      .put('/api/v1' + path)
      .set(h(token))
      .send(body);
  const patch = (path: string, body: object, token = admin) =>
    api()
      .patch('/api/v1' + path)
      .set(h(token))
      .send(body);
  const overview = async (query = '') =>
    (await get('/field-coordination' + query).expect(200)).body as Overview;
  const itemOf = async (project: number) =>
    (await overview('?page_size=100')).items.find(
      (item) => item.project_id === project,
    )!;
  const checklistsOf = (project: number) =>
    ds.getRepository(FieldChecklist).findBy({ projectId: project });

  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    ds = app.get(DataSource);
    admin = await loginAsOrgAdmin(app);
    platform = await loginAsAdmin(app);
    user = await loginAsOrgUser(app);
    const project = async (name: string) =>
      (
        await post('/projects', {
          organization_id: 1,
          company_id: 1,
          name,
        }).expect(201)
      ).body.id as number;
    alpha = await project('Ação Campo Alpha');
    beta = await project('Campo Beta');
    const org = (
      await post(
        '/organizations',
        { legal_name: 'Campo Overview Outra', cnpj: '04252011000110' },
        platform,
      ).expect(201)
    ).body.id as number;
    const company = (
      await post(
        '/companies',
        { organization_id: org, name: 'Outra empresa' },
        platform,
      ).expect(201)
    ).body.id as number;
    foreign = (
      await post(
        '/projects',
        { organization_id: org, company_id: company, name: 'Campo privado' },
        platform,
      ).expect(201)
    ).body.id as number;
  });
  afterAll(async () => {
    await app?.close();
  });

  it('exige sessão e permissão e não mostra projetos de outra organização', async () => {
    expect((await api().get('/api/v1/field-coordination')).status).toBe(401);
    expect((await get('/field-coordination', user)).status).toBe(403);
    expect((await post('/field-coordination/ensure', {}, user)).status).toBe(
      403,
    );
    expect(
      (
        await put(
          `/projects/${alpha}/field-highlight`,
          { color: 'yellow', revision: 0 },
          user,
        )
      ).status,
    ).toBe(403);
    const ids = (await overview('?page_size=100')).items.map(
      (item) => item.project_id,
    );
    expect(ids).toEqual(expect.arrayContaining([alpha, beta]));
    expect(ids).not.toContain(foreign);
    expect(
      (
        await put(`/projects/${foreign}/field-highlight`, {
          color: 'yellow',
          revision: 0,
        })
      ).status,
    ).toBe(403);
  });

  it('cria o check list automático uma única vez, só com modelo na organização', async () => {
    // Sem modelo de campo: nada a criar.
    expect(
      (await post('/field-coordination/ensure', {}).expect(200)).body,
    ).toEqual({ created: 0 });
    expect((await itemOf(alpha)).checklist).toBeNull();
    const model = await post('/organizations/1/field-templates', {
      name: 'Check list - Campo',
      definition: definition(),
    }).expect(201);
    expect(model.body.id).toEqual(expect.any(Number));
    const first = (await post('/field-coordination/ensure', {}).expect(200))
      .body as { created: number };
    expect(first.created).toBeGreaterThanOrEqual(2);
    // Repetir não cria outro (idempotente), nem em paralelo.
    const again = await Promise.all([
      post('/field-coordination/ensure', {}),
      post('/field-coordination/ensure', {}),
    ]);
    for (const response of again) {
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ created: 0 });
    }
    expect(await checklistsOf(alpha)).toHaveLength(1);
    expect(await checklistsOf(beta)).toHaveLength(1);
    expect(await checklistsOf(foreign)).toHaveLength(0);
    expect(
      await ds
        .getRepository(FieldCommand)
        .countBy({ projectId: alpha, commandKey: 'auto-field-checklist-v1' }),
    ).toBe(1);
    const item = await itemOf(alpha);
    expect(item.checklist).toMatchObject({
      status: 'open',
      done: 0,
      total: 2,
    });
    expect(item).toHaveProperty('state');
    expect(item.year).toEqual(expect.any(Number));
  });

  it('cria o check list ao ativar o projeto', async () => {
    const fresh = (
      await post('/projects', {
        organization_id: 1,
        company_id: 1,
        name: 'Campo ativado',
      }).expect(201)
    ).body.id as number;
    expect(await checklistsOf(fresh)).toHaveLength(0);
    await post(`/projects/${fresh}/activate`, {}).expect(200);
    expect(await checklistsOf(fresh)).toHaveLength(1);
    await post(`/projects/${fresh}/deactivate`, {}).expect(200);
    await post(`/projects/${fresh}/reactivate`, {}).expect(200);
    expect(await checklistsOf(fresh)).toHaveLength(1);
  });

  it('conclui sozinho com as obrigatórias, reabre ao desmarcar e reflete na lista e no aviso', async () => {
    const checklist = (await checklistsOf(alpha))[0];
    const base = `/projects/${alpha}/field-coordination/${checklist.id}`;
    const tasks = (await get(base + '/tasks').expect(200)).body.items as Array<{
      id: number;
      stableId: string;
    }>;
    const id = (stable: string) => tasks.find((t) => t.stableId === stable)!.id;
    const before = (await get('/field-coordination/open-summary').expect(200))
      .body as { open: number };
    let revision = checklist.revision;
    const mark = async (stable: string, state: string, reason?: string) => {
      const response = await patch(`${base}/tasks/${id(stable)}`, {
        revision,
        state,
        ...(reason ? { reason } : {}),
      }).expect(200);
      revision = response.body.revision as number;
      return response.body as { status: string };
    };
    expect((await mark('a', 'completed')).status).toBe('open');
    expect((await mark('b', 'completed')).status).toBe('completed');
    // A seção não obrigatória continua editável com o check list 100%.
    expect((await mark('c', 'completed')).status).toBe('completed');
    expect((await mark('c', 'pending', 'Nova rodada diária')).status).toBe(
      'completed',
    );
    let item = await itemOf(alpha);
    expect(item.checklist).toMatchObject({
      status: 'completed',
      done: 2,
      total: 2,
      completed_at: expect.any(String),
    });
    expect(
      (await get('/field-coordination/open-summary').expect(200)).body,
    ).toEqual({ open: before.open - 1 });
    expect(
      (await overview('?pending_only=true&page_size=100')).items.map(
        (i) => i.project_id,
      ),
    ).not.toContain(alpha);
    const kpis = (await overview()).kpis;
    expect(kpis.completed).toBeGreaterThanOrEqual(1);
    expect(kpis.open_projects).toBe(kpis.completed + kpis.in_progress);
    // Desmarcar uma obrigatória reabre.
    expect((await mark('b', 'pending', 'Refazer')).status).toBe('open');
    item = await itemOf(alpha);
    expect(item.checklist).toMatchObject({
      status: 'open',
      completed_at: null,
    });
    const operations = (
      await ds.getRepository(FieldAudit).findBy({ checklistId: checklist.id })
    ).map((audit) => [audit.operation, audit.changes]);
    expect(operations).toEqual(
      expect.arrayContaining([
        ['CHECKLIST_COMPLETE', expect.objectContaining({ automatic: true })],
        ['CHECKLIST_REOPEN', expect.objectContaining({ automatic: true })],
      ]),
    );
  });

  it('busca sem acento e ordena destacados primeiro (amarelo, depois roxo)', async () => {
    expect(
      (await overview('?search=acao%20campo')).items.map((i) => i.project_id),
    ).toEqual([alpha]);
    await put(`/projects/${beta}/field-highlight`, {
      color: 'purple',
      revision: 0,
    }).expect(200);
    await put(`/projects/${alpha}/field-highlight`, {
      color: 'yellow',
      revision: 0,
    }).expect(200);
    const order = (await overview('?page_size=100')).items.map(
      (i) => i.project_id,
    );
    expect(order.slice(0, 2)).toEqual([alpha, beta]);
  });

  it('grava o destaque com revisão: repetir não muda, revisão antiga é recusada, com histórico', async () => {
    const path = `/projects/${beta}/field-highlight`;
    const current = (await itemOf(beta)).highlight;
    expect(current).toEqual({ color: 'purple', revision: 1 });
    expect(
      (await put(path, { color: 'purple', revision: 1 }).expect(200)).body,
    ).toEqual({ color: 'purple', revision: 1 });
    expect((await put(path, { color: 'yellow', revision: 0 })).status).toBe(
      409,
    );
    expect((await put(path, { color: 'green', revision: 1 })).status).toBe(400);
    expect(
      (await put(path, { color: null, revision: 1 }).expect(200)).body,
    ).toEqual({ color: null, revision: 2 });
    expect((await itemOf(beta)).highlight).toEqual({
      color: null,
      revision: 2,
    });
    const audits = await ds
      .getRepository(FieldAudit)
      .findBy({ projectId: beta, operation: 'HIGHLIGHT_SET' });
    expect(audits.map((a) => a.changes)).toEqual(
      expect.arrayContaining([{ color: { before: 'purple', after: null } }]),
    );
  });
});
