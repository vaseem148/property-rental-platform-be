import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

export const DEMO_PASSWORD = 'Demo@123';

export const DEMO = {
  tenant: 'tenant@sakan.demo',
  agent: 'agent@sakan.demo',
  admin: 'admin@sakan.demo',
} as const;

export interface Session {
  token: string;
  userId: string;
  cookie: string;
}

/**
 * Boots the real AppModule with the same pipeline as main.ts. Each test file gets its own
 * in-memory PGlite database (see setup-env.ts), seeded on startup.
 */
export async function createTestApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return app;
}

export const http = (app: NestExpressApplication) => request(app.getHttpServer());

export async function login(
  app: NestExpressApplication,
  email: string,
  password = DEMO_PASSWORD,
): Promise<Session> {
  const res = await http(app).post('/api/auth/login').send({ email, password }).expect(200);
  return {
    token: res.body.accessToken,
    userId: res.body.user.id,
    cookie: refreshCookie(res.headers),
  };
}

/** The `name=value` part of the refresh cookie from a response. */
export function refreshCookie(headers: Record<string, unknown>): string {
  const cookies = (headers['set-cookie'] ?? []) as string[];
  const match = cookies.find((cookie) => cookie.startsWith('sakan_rt='));
  if (!match) throw new Error('No refresh cookie in response');
  return match.split(';')[0];
}

export const bearer = (session: Session) => ({ Authorization: `Bearer ${session.token}` });

/** An ISO date-time `days` from now, on the hour. */
export function daysFromNow(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  date.setUTCMinutes(0, 0, 0);
  return date.toISOString();
}
