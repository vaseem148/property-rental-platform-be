import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { AppConfig } from '../../config/app-config.service';
import type { DatabaseConnection } from '../../database/database.types';
import { openDatabase } from '../../database/open-database';
import { refreshTokens, users } from '../../database/schema';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { hashToken, RefreshTokenService } from './refresh-token.service';

// Runs against a real (in-memory, WASM) Postgres instead of mocked repositories.
describe('AuthService with rotating refresh tokens', () => {
  let connection: DatabaseConnection;
  let auth: AuthService;
  let tokens: RefreshTokenService;
  const jwt = new JwtService({
    secret: 'test-secret-that-is-at-least-32-characters',
    signOptions: { expiresIn: 900 },
  });
  const settings: Record<string, unknown> = {
    REFRESH_TOKEN_TTL_DAYS: 7,
    JWT_ACCESS_TTL_SECONDS: 900,
    REFRESH_REUSE_GRACE_SECONDS: 0,
  };
  const config = { get: (key: string) => settings[key] } as unknown as AppConfig;

  beforeAll(async () => {
    connection = await openDatabase({ pgliteDataDir: 'memory://' });
    tokens = new RefreshTokenService(connection.db, config);
    auth = new AuthService(new UsersService(connection.db), tokens, jwt, config);
    await connection.db.insert(users).values({
      email: 'layla@example.com',
      name: 'Layla',
      role: 'tenant',
      passwordHash: await bcrypt.hash('Secret123', 4),
    });
  });

  afterAll(() => connection.close());

  const login = () => auth.login({ email: 'layla@example.com', password: 'Secret123' });

  it('issues a signed 15-minute access token on login', async () => {
    const { session } = await login();
    const payload = await jwt.verifyAsync<{ email: string; role: string }>(session.accessToken);
    expect(payload).toMatchObject({ email: 'layla@example.com', role: 'tenant' });
    expect(session.expiresIn).toBe(900);
    expect(session.user).not.toHaveProperty('passwordHash');
  });

  it('rejects a wrong password with a generic message', async () => {
    await expect(auth.login({ email: 'layla@example.com', password: 'nope' })).rejects.toThrow(
      new UnauthorizedException('Email or password is incorrect'),
    );
    await expect(auth.login({ email: 'nobody@example.com', password: 'nope' })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('stores only a hash of the refresh token', async () => {
    const { refreshToken } = await login();
    const [row] = await connection.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.id, refreshToken.id));
    expect(row?.tokenHash).toBe(hashToken(refreshToken.token));
    expect(row?.tokenHash).not.toContain(refreshToken.token);
  });

  it('rotates: each refresh revokes the old token and issues a new one in the same family', async () => {
    const first = await login();
    const second = await auth.refresh(first.refreshToken.token);
    expect(second.refreshToken.token).not.toBe(first.refreshToken.token);

    const rows = await connection.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.id, first.refreshToken.id));
    expect(rows[0]?.revokedAt).toBeInstanceOf(Date);
    expect(rows[0]?.replacedById).toBe(second.refreshToken.id);
  });

  it('treats reuse of a rotated token as theft and revokes the whole family', async () => {
    const first = await login();
    const second = await auth.refresh(first.refreshToken.token);

    await expect(auth.refresh(first.refreshToken.token)).rejects.toThrow(
      'Refresh token has already been used',
    );
    // The attacker's replay also logged out the legitimate holder of the newest token.
    await expect(auth.refresh(second.refreshToken.token)).rejects.toThrow(UnauthorizedException);
  });

  it('treats a replay within the grace window as a multi-tab race, not theft', async () => {
    settings.REFRESH_REUSE_GRACE_SECONDS = 10;
    try {
      const first = await login();
      const second = await auth.refresh(first.refreshToken.token);

      await expect(auth.refresh(first.refreshToken.token)).rejects.toThrow(
        'Refresh token was just rotated',
      );
      // The newest token survives, so the other tab simply retries with it.
      await expect(auth.refresh(second.refreshToken.token)).resolves.toBeDefined();
    } finally {
      settings.REFRESH_REUSE_GRACE_SECONDS = 0;
    }
  });

  it('rejects unknown and expired tokens', async () => {
    await expect(auth.refresh('not-a-real-token')).rejects.toThrow(
      'Refresh token is not recognised',
    );
    await expect(auth.refresh(undefined)).rejects.toThrow('No refresh token');

    const { refreshToken } = await login();
    await connection.db
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(refreshTokens.id, refreshToken.id));
    await expect(auth.refresh(refreshToken.token)).rejects.toThrow('Refresh token has expired');
  });

  it('logout revokes the session family', async () => {
    const { refreshToken } = await login();
    await auth.logout(refreshToken.token);
    await expect(auth.refresh(refreshToken.token)).rejects.toThrow(UnauthorizedException);
  });

  it('blocks deactivated accounts', async () => {
    await connection.db
      .update(users)
      .set({ isActive: false })
      .where(eq(users.email, 'layla@example.com'));
    await expect(login()).rejects.toThrow(ForbiddenException);
    await connection.db
      .update(users)
      .set({ isActive: true })
      .where(eq(users.email, 'layla@example.com'));
  });
});
