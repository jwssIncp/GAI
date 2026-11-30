import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import {
  createTestApp,
  loginAsOrgAdmin,
  loginAsOrgUser,
  seedTestData,
} from '../test-app.helper';

describe('Inventory operations and accountabilities (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let userToken: string;
  beforeAll(async () => {
    app = await createTestApp();
    await seedTestData(app);
    token = await loginAsOrgAdmin(app);
    userToken = await loginAsOrgUser(app);
  });
  afterAll(async () => app.close());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('enforces authentication and module permissions', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/projects/1/inventory-sessions')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/projects/1/inventory-sessions')
      .set({ Authorization: `Bearer ${userToken}` })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/projects/1/expense-accountabilities')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/projects/1/expense-accountabilities')
      .set({ Authorization: `Bearer ${userToken}` })
      .expect(403);
  });

  it('preserves initial evidence when requesting and recording a reinventory', async () => {
    const project = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth())
      .send({ organization_id: 1, company_id: 1, name: 'Operacao historica' })
      .expect(201);
    const agent = await request(app.getHttpServer())
      .post('/api/v1/field-agents')
      .set(auth())
      .send({ name: 'Inventariante historico' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/field-agents`)
      .set(auth())
      .send({ field_agent_id: agent.body.id })
      .expect(201);
    const item = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/inventory-items`)
      .set(auth())
      .send({ description: 'Notebook', old_plate: 'OLD-001' })
      .expect(201);
    const session = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/inventory-sessions`)
      .set(auth())
      .send({ name: 'Campanha 1' })
      .expect(201);
    const started = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/start`,
      )
      .set(auth())
      .expect(200);
    const first = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/rounds/${started.body.round.id}/observations`,
      )
      .set(auth())
      .send({
        inventory_item_id: item.body.id,
        field_agent_id: agent.body.id,
        idempotency_key: 'mobile-observation-0001',
        result: 'divergent',
        observed_plate: 'NEW-001',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/rounds/${started.body.round.id}/observations`,
      )
      .set(auth())
      .send({
        inventory_item_id: item.body.id,
        field_agent_id: agent.body.id,
        idempotency_key: 'mobile-observation-0001',
        result: 'divergent',
        observed_plate: 'NEW-001',
      })
      .expect(201)
      .expect((response) => expect(response.body.id).toBe(first.body.id));
    const reinventory = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/reinventory`,
      )
      .set(auth())
      .send({
        inventory_item_id: item.body.id,
        reason: 'Confirmar placa divergente',
      })
      .expect(201);
    const second = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/rounds/${reinventory.body.id}/observations`,
      )
      .set(auth())
      .send({
        inventory_item_id: item.body.id,
        field_agent_id: agent.body.id,
        idempotency_key: 'mobile-observation-0002',
        result: 'found',
        observed_plate: 'NEW-001',
      })
      .expect(201);
    expect(second.body.prior_observation_id).toBe(first.body.id);
    const secondReinventory = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/reinventory`,
      )
      .set(auth())
      .send({ inventory_item_id: item.body.id, reason: 'Terceira leitura' })
      .expect(201);
    const third = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/rounds/${secondReinventory.body.id}/observations`,
      )
      .set(auth())
      .send({
        inventory_item_id: item.body.id,
        field_agent_id: agent.body.id,
        idempotency_key: 'mobile-observation-0003',
        result: 'divergent',
        observed_plate: 'THIRD-001',
      })
      .expect(201);
    expect(third.body.prior_observation_id).toBe(second.body.id);
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/observations`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => {
        expect(response.body.items).toHaveLength(3);
        expect(response.body.total_items).toBe(3);
        // Nome do inventariante na própria resposta (sem leitura por item).
        expect(response.body.items[0].field_agent_name).toBe(
          'Inventariante historico',
        );
      });
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${session.body.id}/rounds`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => {
        const reinventoryRound = response.body.items.find(
          (r: { requested_by_id: number | null }) => r.requested_by_id,
        );
        expect(reinventoryRound.requested_by_name).toEqual(expect.any(String));
      });
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-items/${item.body.id}/plate-history`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => {
        expect(response.body.items[0].previous_plate).toBe('OLD001');
        expect(
          response.body.items.map(
            (row: { observed_plate: string }) => row.observed_plate,
          ),
        ).toEqual(['NEW001', 'NEW001', 'THIRD001']);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.body.id}/dashboard`)
      .set(auth())
      .expect(200)
      .expect((response) => {
        expect(response.body.inventory).toMatchObject({
          inventoried_items: 1,
          observations: 3,
          inventory_sessions: 1,
          inventory_rounds: 3,
          reinventory_rounds: 2,
        });
      });
  });

  it('closes an accountability with server-calculated total and exact installments', async () => {
    const project = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth())
      .send({ organization_id: 1, company_id: 1, name: 'Prestacao segura' })
      .expect(201);
    const agent = await request(app.getHttpServer())
      .post('/api/v1/field-agents')
      .set(auth())
      .send({ name: 'Inventariante financeiro' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/field-agents`)
      .set(auth())
      .send({ field_agent_id: agent.body.id })
      .expect(201);
    const expense = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/expenses`)
      .set(auth())
      .send({
        field_agent_id: agent.body.id,
        description: 'Hospedagem',
        expense_date: '2026-08-01',
        amount: '100.00',
      })
      .expect(201);
    const accountability = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/expense-accountabilities`)
      .set(auth())
      .send({
        field_agent_id: agent.body.id,
        period_start: '2026-08-01',
        period_end: '2026-08-31',
      })
      .expect(201);
    const otherProject = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth())
      .send({
        organization_id: 1,
        company_id: 1,
        name: 'Projeto de outra despesa',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProject.body.id}/field-agents`)
      .set(auth())
      .send({ field_agent_id: agent.body.id })
      .expect(201);
    const otherExpense = await request(app.getHttpServer())
      .post(`/api/v1/projects/${otherProject.body.id}/expenses`)
      .set(auth())
      .send({
        field_agent_id: agent.body.id,
        description: 'Despesa projeto B',
        expense_date: '2026-08-01',
        amount: '5.00',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/expense-accountabilities/${accountability.body.id}/expenses`,
      )
      .set(auth())
      .send({ expense_id: otherExpense.body.id })
      .expect(404);
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/expense-accountabilities/${accountability.body.id}/expenses`,
      )
      .set(auth())
      .send({ expense_id: expense.body.id })
      .expect((response) => {
        if (response.status !== 200)
          throw new Error(
            `add expense failed: ${JSON.stringify(response.body)}`,
          );
      });
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/expense-accountabilities/${accountability.body.id}/close`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => expect(response.body.total_amount).toBe('100.00'));
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/expenses/${expense.body.id}/installments/generate`,
      )
      .set(auth())
      .send({
        count: 3,
        first_due_date: '2026-09-01',
        origin: 'Compra a prazo',
      })
      .expect(201)
      .expect((response) =>
        expect(
          response.body.map((row: { amount: string }) => row.amount),
        ).toEqual(['33.34', '33.33', '33.33']),
      );
  });

  it('materializes a physical-base payload idempotently without changing the master plate', async () => {
    const project = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth())
      .send({ organization_id: 1, company_id: 1, name: 'Importacao fisica' })
      .expect(201);
    const agent = await request(app.getHttpServer())
      .post('/api/v1/field-agents')
      .set(auth())
      .send({ name: 'Inventariante importacao' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/field-agents`)
      .set(auth())
      .send({ field_agent_id: agent.body.id })
      .expect(201);
    const item = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/inventory-items`)
      .set(auth())
      .send({ description: 'Ativo importado', old_plate: 'ABC001' })
      .expect(201);
    const operationSession = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/inventory-sessions`)
      .set(auth())
      .send({ name: 'Campanha importada' })
      .expect(201);
    const started = await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${operationSession.body.id}/start`,
      )
      .set(auth())
      .expect(200);
    const importSession = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.body.id}/import-sessions`)
      .set(auth())
      .send({
        type: 'physical_observations_import',
        source: 'migration',
        metadata: {
          inventory_session_id: operationSession.body.id,
          round_id: started.body.round.id,
          field_agent_id: agent.body.id,
        },
      })
      .expect(201);
    const payload = {
      payload_number: 1,
      idempotency_key: 'physical-base-payload-1',
      items: [
        {
          operation: 'upsert',
          inventory_item_id: item.body.id,
          observed_plate: 'ABC002',
          observation_result: 'divergent',
          captured_at: '2026-03-31T23:59:59-03:00',
        },
      ],
    };
    for (const captured_at of [
      '2026-02-30T12:00:00Z',
      '2026-03-31T23:59:59',
      '',
    ]) {
      await request(app.getHttpServer())
        .post(
          `/api/v1/projects/${project.body.id}/import-sessions/${importSession.body.id}/payloads`,
        )
        .set(auth())
        .send({
          ...payload,
          items: [{ ...payload.items[0], captured_at }],
        })
        .expect(400);
    }
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${operationSession.body.id}/observations`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => expect(response.body.total_items).toBe(0));
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/import-sessions/${importSession.body.id}/payloads`,
      )
      .set(auth())
      .send(payload)
      .expect(201)
      .expect((response) => {
        expect(response.body.created_count).toBe(1);
        expect(response.body.failed_count).toBe(0);
      });
    await request(app.getHttpServer())
      .post(
        `/api/v1/projects/${project.body.id}/import-sessions/${importSession.body.id}/payloads`,
      )
      .set(auth())
      .send(payload)
      .expect(201);
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-sessions/${operationSession.body.id}/observations`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => {
        expect(response.body.total_items).toBe(1);
        expect(response.body.items[0].captured_at).toBe(
          '2026-04-01T02:59:59.000Z',
        );
      });
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-items/${item.body.id}/plate-history`,
      )
      .set(auth())
      .expect(200)
      .expect((response) =>
        expect(response.body.items[0]).toMatchObject({
          previous_plate: 'ABC001',
          observed_plate: 'ABC002',
          source: 'physical_base',
        }),
      );
    await request(app.getHttpServer())
      .get(
        `/api/v1/projects/${project.body.id}/inventory-items/${item.body.id}`,
      )
      .set(auth())
      .expect(200)
      .expect((response) => expect(response.body.old_plate).toBe('ABC001'));
  });

  it('não consolida duas vezes o mesmo bem quando a conciliação é rodada de novo', async () => {
    const server = app.getHttpServer();
    const p = (
      await request(server)
        .post('/api/v1/projects')
        .set(auth())
        .send({ organization_id: 1, company_id: 1, name: 'Consolidacao unica' })
        .expect(201)
    ).body.id as number;
    const base = `/api/v1/projects/${p}`;
    const agent = (
      await request(server)
        .post('/api/v1/field-agents')
        .set(auth())
        .send({ name: 'Inventariante consolidacao' })
        .expect(201)
    ).body.id as number;
    await request(server)
      .post(`${base}/field-agents`)
      .set(auth())
      .send({ field_agent_id: agent })
      .expect(201);
    const item = (
      await request(server)
        .post(`${base}/inventory-items`)
        .set(auth())
        .send({ description: 'Mesa', new_plate: 'CONS-1' })
        .expect(201)
    ).body.id as number;
    const session = (
      await request(server)
        .post(`${base}/inventory-sessions`)
        .set(auth())
        .send({ name: 'Sessao consolidacao' })
        .expect(201)
    ).body.id as number;
    const round = (
      await request(server)
        .post(`${base}/inventory-sessions/${session}/start`)
        .set(auth())
        .expect(200)
    ).body.round.id as number;
    await request(server)
      .post(
        `${base}/inventory-sessions/${session}/rounds/${round}/observations`,
      )
      .set(auth())
      .send({
        inventory_item_id: item,
        field_agent_id: agent,
        result: 'found',
        observed_plate: 'CONS-1',
      })
      .expect(201);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([{ placa: 'CONS-1', descricao_01: 'Mesa' }]),
      'Base',
    );
    await request(server)
      .post(`${base}/accounting-imports`)
      .set(auth())
      .attach(
        'file',
        XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
        'base.xlsx',
      )
      .expect(201);
    const reconcile = async () =>
      (
        await request(server)
          .post(`${base}/inventory-sessions/${session}/reconciliations`)
          .set(auth())
          .expect(201)
      ).body.records[0] as { id: number; status: string };
    const consolidate = (id: number, decision: string) =>
      request(server)
        .post(
          `${base}/inventory-sessions/${session}/reconciliations/${id}/consolidate`,
        )
        .set(auth())
        .send({ decision });
    const first = await reconcile();
    expect(first.status).toBe('matched');
    await consolidate(first.id, 'accepted').expect(201);
    const second = await reconcile();
    const refused = await consolidate(second.id, 'accepted').expect(409);
    expect(second.id).not.toBe(first.id);
    expect((refused.body as { code: string }).code).toBe(
      'ITEM_ALREADY_CONSOLIDATED',
    );
    if (second.id !== first.id)
      await consolidate(second.id, 'rejected').expect(201);
  });
});
