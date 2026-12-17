import type { NestExpressApplication } from '@nestjs/platform-express';
import { DEMO, type Session, bearer, createTestApp, http, login } from './utils/test-app';

// Smallest valid PNG: signature + IHDR + IDAT + IEND for a 1x1 pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const draft = (images: string[]) => ({
  titleEn: 'Bright 1BR with canal view in Business Bay',
  titleAr: 'شقة غرفة نوم مطلة على القناة في الخليج التجاري',
  descriptionEn:
    'A bright one-bedroom apartment overlooking the Dubai Water Canal, a short walk from the metro.',
  descriptionAr: 'شقة مشرقة بغرفة نوم واحدة تطل على قناة دبي المائية وقريبة من المترو.',
  type: 'apartment',
  bedrooms: 1,
  bathrooms: 2,
  sizeSqft: 820,
  annualRent: 98000,
  cheques: 4,
  furnished: false,
  petsAllowed: false,
  amenities: ['pool', 'gym', 'balcony'],
  area: 'business-bay',
  lat: 25.1868,
  lng: 55.2654,
  metroStation: 'Business Bay',
  metroDistanceM: 450,
  images,
});

describe('Agent listings and admin moderation (e2e)', () => {
  let app: NestExpressApplication;
  let tenant: Session;
  let agent: Session;
  let admin: Session;

  beforeAll(async () => {
    app = await createTestApp();
    [tenant, agent, admin] = await Promise.all([
      login(app, DEMO.tenant),
      login(app, DEMO.agent),
      login(app, DEMO.admin),
    ]);
  });

  afterAll(() => app.close());

  it('accepts real images only', async () => {
    const ok = await http(app)
      .post('/api/uploads/images')
      .set(bearer(agent))
      .attach('files', PNG, 'pixel.png')
      .expect(201);
    expect(ok.body.urls).toEqual([expect.stringMatching(/^\/uploads\/[\w-]+\.png$/)]);
    await http(app)
      .get(ok.body.urls[0])
      .expect(200)
      .expect('Content-Type', /image\/png/);

    await http(app)
      .post('/api/uploads/images')
      .set(bearer(agent))
      .attach('files', Buffer.from('<?php echo 1; ?>'), 'evil.png')
      .expect(400);
    await http(app)
      .post('/api/uploads/images')
      .set(bearer(tenant))
      .attach('files', PNG, 'pixel.png')
      .expect(403);
  });

  it('publishes an agent listing only after admin approval', async () => {
    const { body: upload } = await http(app)
      .post('/api/uploads/images')
      .set(bearer(agent))
      .attach('files', PNG, 'pixel.png')
      .expect(201);

    await http(app)
      .post('/api/agent/listings')
      .set(bearer(tenant))
      .send(draft(upload.urls))
      .expect(403);
    await http(app)
      .post('/api/agent/listings')
      .set(bearer(agent))
      .send(draft(['https://example.com/x.jpg']))
      .expect(400);

    const created = await http(app)
      .post('/api/agent/listings')
      .set(bearer(agent))
      .send(draft(upload.urls))
      .expect(201);
    expect(created.body).toMatchObject({ status: 'draft', perCheque: 24500 });
    const id: string = created.body.id;

    // Drafts are invisible to the public and cannot be activated by the agent.
    await http(app).get(`/api/listings/${id}`).expect(404);
    await http(app)
      .patch(`/api/agent/listings/${id}/status`)
      .set(bearer(agent))
      .send({ status: 'active' })
      .expect(403);

    const pending = await http(app)
      .get('/api/admin/listings')
      .query({ status: 'pending' })
      .set(bearer(admin))
      .expect(200);
    expect((pending.body.items as { id: string }[]).map((item) => item.id)).toContain(id);

    await http(app).post(`/api/admin/listings/${id}/approve`).set(bearer(admin)).expect(204);
    const published = await http(app).get(`/api/listings/${id}`).expect(200);
    expect(published.body).toMatchObject({ status: 'active', titleEn: draft([]).titleEn });

    // The agent can mark it rented, which hides it from search again.
    await http(app)
      .patch(`/api/agent/listings/${id}/status`)
      .set(bearer(agent))
      .send({ status: 'rented' })
      .expect(200);
    const search = await http(app)
      .get('/api/listings')
      .query({ area: 'business-bay', pageSize: 50 })
      .expect(200);
    expect((search.body.items as { id: string }[]).map((item) => item.id)).not.toContain(id);
  });

  it('lets admins reject a draft with a reason', async () => {
    const created = await http(app)
      .post('/api/agent/listings')
      .set(bearer(agent))
      .send(draft(['https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1600']))
      .expect(201);

    await http(app)
      .post(`/api/admin/listings/${created.body.id}/reject`)
      .set(bearer(admin))
      .send({})
      .expect(400);
    await http(app)
      .post(`/api/admin/listings/${created.body.id}/reject`)
      .set(bearer(admin))
      .send({ reason: 'Please add photos of the bedroom.' })
      .expect(204);

    const { body } = await http(app)
      .get(`/api/agent/listings/${created.body.id}`)
      .set(bearer(agent))
      .expect(200);
    expect(body).toMatchObject({
      status: 'draft',
      reviewNote: 'Please add photos of the bedroom.',
      submittedAt: null,
    });
  });

  it('serves platform stats and analytics', async () => {
    const stats = await http(app).get('/api/admin/stats').set(bearer(admin)).expect(200);
    expect(stats.body).toEqual(
      expect.objectContaining({ listings: expect.any(Object), users: expect.any(Object) }),
    );

    const analytics = await http(app)
      .get('/api/agent/analytics')
      .query({ days: 30 })
      .set(bearer(agent))
      .expect(200);
    expect(analytics.body.series).toHaveLength(30);
  });
});
