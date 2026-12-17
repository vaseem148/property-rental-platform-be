import type { NestExpressApplication } from '@nestjs/platform-express';
import { DEMO, bearer, createTestApp, http, login, refreshCookie } from './utils/test-app';

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(() => app.close());

  it.each([
    [DEMO.tenant, 'tenant'],
    [DEMO.agent, 'agent'],
    [DEMO.admin, 'admin'],
  ])('logs in %s as %s with an httpOnly refresh cookie', async (email, role) => {
    const res = await http(app)
      .post('/api/auth/login')
      .send({ email, password: 'Demo@123' })
      .expect(200);

    expect(res.body).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 900,
      user: { email, role },
    });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('sakan_rt='),
    );
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('rejects a wrong password with the standard error shape', async () => {
    const res = await http(app)
      .post('/api/auth/login')
      .send({ email: DEMO.tenant, password: 'nope-nope' })
      .expect(401);
    expect(res.body).toMatchObject({
      statusCode: 401,
      error: 'Unauthorized',
      path: '/api/auth/login',
    });
    expect(res.body.timestamp).toEqual(expect.any(String));
  });

  it('returns validation details for a bad payload', async () => {
    const res = await http(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', extra: true })
      .expect(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.details).toEqual(expect.arrayContaining([expect.stringMatching(/email/)]));
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.stringMatching(/extra should not exist/)]),
    );
  });

  it('registers a tenant and refuses a duplicate email', async () => {
    const body = {
      name: 'Test Tenant',
      email: 'new.tenant@example.com',
      password: 'Str0ng!pass',
      role: 'tenant',
    };
    const res = await http(app).post('/api/auth/register').send(body).expect(201);
    expect(res.body.user).toMatchObject({ email: body.email, role: 'tenant' });

    await http(app).post('/api/auth/register').send(body).expect(409);
  });

  it('protects /auth/me and enforces roles', async () => {
    await http(app).get('/api/auth/me').expect(401);

    const tenant = await login(app, DEMO.tenant);
    const me = await http(app).get('/api/auth/me').set(bearer(tenant)).expect(200);
    expect(me.body.email).toBe(DEMO.tenant);

    await http(app).get('/api/admin/stats').set(bearer(tenant)).expect(403);
    await http(app).get('/api/auth/me').set({ Authorization: 'Bearer garbage' }).expect(401);
  });

  it('rotates the refresh token and revokes the family when an old one is replayed', async () => {
    const session = await login(app, DEMO.agent);

    const first = await http(app)
      .post('/api/auth/refresh')
      .set('Cookie', session.cookie)
      .expect(200);
    expect(first.body.accessToken).toEqual(expect.any(String));
    const rotated = refreshCookie(first.headers);
    expect(rotated).not.toBe(session.cookie);

    // Replaying the old token looks like theft: it fails and kills the rotated token too.
    await http(app).post('/api/auth/refresh').set('Cookie', session.cookie).expect(401);
    await http(app).post('/api/auth/refresh').set('Cookie', rotated).expect(401);
  });

  it('logs out by revoking the refresh token', async () => {
    const session = await login(app, DEMO.tenant);
    await http(app).post('/api/auth/logout').set('Cookie', session.cookie).expect(204);
    await http(app).post('/api/auth/refresh').set('Cookie', session.cookie).expect(401);
  });
});
