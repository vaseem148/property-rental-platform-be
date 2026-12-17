import type { NestExpressApplication } from '@nestjs/platform-express';
import { type Socket, io } from 'socket.io-client';
import { DEMO, type Session, bearer, createTestApp, http, login } from './utils/test-app';

type Ack<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

describe('Chat (e2e)', () => {
  let app: NestExpressApplication;
  let baseUrl: string;
  let tenant: Session;
  let agent: Session;
  let listingId: string;
  const sockets: Socket[] = [];

  const connect = (token?: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(`${baseUrl}/chat`, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        reconnection: false,
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });

  const emit = <T>(socket: Socket, event: string, payload: unknown) =>
    socket.timeout(5000).emitWithAck(event, payload) as Promise<Ack<T>>;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    baseUrl = await app.getUrl();
    tenant = await login(app, DEMO.tenant);
    agent = await login(app, DEMO.agent);
    const { body } = await http(app).get('/api/agent/listings').set(bearer(agent)).expect(200);
    listingId = (body as { id: string; status: string }[]).find(
      (listing) => listing.status === 'active',
    )!.id;
  });

  afterAll(async () => {
    sockets.forEach((socket) => socket.disconnect());
    await app.close();
  });

  it('rejects sockets without a valid access token', async () => {
    await expect(connect()).rejects.toThrow('unauthorized');
    await expect(connect('not-a-jwt')).rejects.toThrow('unauthorized');
  });

  it('delivers messages in real time and tracks unread counts', async () => {
    const started = await http(app)
      .post('/api/conversations')
      .set(bearer(tenant))
      .send({ listingId })
      .expect(201);
    const conversationId: string = started.body.id;

    // One conversation per tenant and listing.
    const again = await http(app)
      .post('/api/conversations')
      .set(bearer(tenant))
      .send({ listingId })
      .expect(201);
    expect(again.body.id).toBe(conversationId);

    const tenantSocket = await connect(tenant.token);
    const agentSocket = await connect(agent.token);
    expect(await emit(tenantSocket, 'conversation:join', { conversationId })).toEqual({ ok: true });
    expect(await emit(agentSocket, 'conversation:join', { conversationId })).toEqual({ ok: true });

    const { body: before } = await http(app)
      .get('/api/conversations/unread-count')
      .set(bearer(agent))
      .expect(200);

    const typing = new Promise((resolve) => agentSocket.once('typing', resolve));
    await emit(tenantSocket, 'typing', { conversationId, isTyping: true });
    expect(await typing).toMatchObject({ conversationId, userId: tenant.userId, isTyping: true });

    const received = new Promise<{ body: string; senderId: string }>((resolve) =>
      agentSocket.once('message:new', resolve),
    );
    const sent = await emit<{ id: string }>(tenantSocket, 'message:send', {
      conversationId,
      body: 'Is parking included?',
    });
    expect(sent.ok).toBe(true);
    expect(await received).toMatchObject({ body: 'Is parking included?', senderId: tenant.userId });

    const { body: after } = await http(app)
      .get('/api/conversations/unread-count')
      .set(bearer(agent))
      .expect(200);
    expect(after.count).toBe(before.count + 1);

    expect(await emit(agentSocket, 'conversation:read', { conversationId })).toEqual({ ok: true });
    const { body: summary } = await http(app)
      .get(`/api/conversations/${conversationId}`)
      .set(bearer(agent))
      .expect(200);
    expect(summary).toMatchObject({
      unreadCount: 0,
      lastMessage: { body: 'Is parking included?' },
    });
  });

  it('keeps other users out of a conversation', async () => {
    const { body } = await http(app)
      .post('/api/conversations')
      .set(bearer(tenant))
      .send({ listingId })
      .expect(201);
    const outsider = await login(app, 'james.whitfield@sakan.demo');
    const socket = await connect(outsider.token);

    expect(await emit(socket, 'conversation:join', { conversationId: body.id })).toMatchObject({
      ok: false,
    });
    await http(app).get(`/api/conversations/${body.id}/messages`).set(bearer(outsider)).expect(403);
  });

  it('validates socket payloads', async () => {
    const socket = await connect(tenant.token);
    expect(await emit(socket, 'message:send', { conversationId: 'nope', body: '' })).toEqual({
      ok: false,
      error: 'Invalid payload',
    });
  });
});
