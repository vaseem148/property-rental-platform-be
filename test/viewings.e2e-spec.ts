import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  DEMO,
  type Session,
  bearer,
  createTestApp,
  daysFromNow,
  http,
  login,
} from './utils/test-app';

describe('Viewing flow (e2e)', () => {
  let app: NestExpressApplication;
  let tenant: Session;
  let agent: Session;
  let otherAgent: Session;
  let listingId: string;

  beforeAll(async () => {
    app = await createTestApp();
    await http(app)
      .post('/api/auth/register')
      .send({
        name: 'Viewing Tester',
        email: 'viewer@example.com',
        password: 'Viewing123',
        role: 'tenant',
      })
      .expect(201);
    tenant = await login(app, 'viewer@example.com', 'Viewing123');
    agent = await login(app, DEMO.agent);
    otherAgent = await login(app, 'priya.raman@sakan.demo');

    const { body } = await http(app).get('/api/agent/listings').set(bearer(agent)).expect(200);
    listingId = (body as { id: string; status: string }[]).find(
      (listing) => listing.status === 'active',
    )!.id;
  });

  afterAll(() => app.close());

  it('runs request -> propose -> accept, keeping a history', async () => {
    const requested = await http(app)
      .post('/api/viewings')
      .set(bearer(tenant))
      .send({ listingId, scheduledAt: daysFromNow(3), note: 'After 5pm if possible' })
      .expect(201);
    expect(requested.body).toMatchObject({ status: 'requested', actions: ['cancel'] });
    const id: string = requested.body.id;

    // The agent sees it with their own options.
    const inbox = await http(app).get('/api/viewings').set(bearer(agent)).expect(200);
    const mine = (inbox.body as { id: string; actions: string[] }[]).find(
      (viewing) => viewing.id === id,
    );
    expect(mine?.actions).toEqual(expect.arrayContaining(['approve', 'decline', 'propose']));

    // Tenants cannot approve their own request, and other agents are not part of it.
    await http(app)
      .post(`/api/viewings/${id}/actions`)
      .set(bearer(tenant))
      .send({ action: 'approve' })
      .expect(403);
    await http(app)
      .post(`/api/viewings/${id}/actions`)
      .set(bearer(otherAgent))
      .send({ action: 'approve' })
      .expect(403);

    // Proposing needs a time.
    await http(app)
      .post(`/api/viewings/${id}/actions`)
      .set(bearer(agent))
      .send({ action: 'propose' })
      .expect(400);
    const proposedAt = daysFromNow(4);
    const proposed = await http(app)
      .post(`/api/viewings/${id}/actions`)
      .set(bearer(agent))
      .send({
        action: 'propose',
        scheduledAt: proposedAt,
        note: 'Morning works better for the owner',
      })
      .expect(200);
    expect(proposed.body).toMatchObject({ status: 'reschedule_proposed', proposedAt });

    const accepted = await http(app)
      .post(`/api/viewings/${id}/actions`)
      .set(bearer(tenant))
      .send({ action: 'accept' })
      .expect(200);
    expect(accepted.body).toMatchObject({
      status: 'approved',
      scheduledAt: proposedAt,
      proposedAt: null,
    });

    const history = await http(app).get(`/api/viewings/${id}`).set(bearer(tenant)).expect(200);
    expect((history.body.events as { status: string }[]).map((event) => event.status)).toEqual([
      'requested',
      'reschedule_proposed',
      'approved',
    ]);
  });

  it('refuses a second open request for the same listing', async () => {
    await http(app)
      .post('/api/viewings')
      .set(bearer(tenant))
      .send({ listingId, scheduledAt: daysFromNow(6) })
      .expect(409);
  });

  it('rejects times in the past and non-tenant requesters', async () => {
    await http(app)
      .post('/api/viewings')
      .set(bearer(tenant))
      .send({ listingId, scheduledAt: daysFromNow(-1) })
      .expect(400);
    await http(app)
      .post('/api/viewings')
      .set(bearer(agent))
      .send({ listingId, scheduledAt: daysFromNow(2) })
      .expect(403);
  });

  it('lets the tenant cancel and then book again', async () => {
    const { body: list } = await http(app).get('/api/viewings').set(bearer(tenant)).expect(200);
    const open = (list as { id: string; status: string }[]).find(
      (viewing) => viewing.status === 'approved',
    )!;
    const cancelled = await http(app)
      .post(`/api/viewings/${open.id}/actions`)
      .set(bearer(tenant))
      .send({ action: 'cancel' })
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', actions: [] });
    await http(app)
      .post(`/api/viewings/${open.id}/actions`)
      .set(bearer(agent))
      .send({ action: 'approve' })
      .expect(409);

    await http(app)
      .post('/api/viewings')
      .set(bearer(tenant))
      .send({ listingId, scheduledAt: daysFromNow(7) })
      .expect(201);
  });
});
