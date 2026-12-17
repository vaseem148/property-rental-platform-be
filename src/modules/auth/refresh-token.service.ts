import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppConfig } from '../../config/app-config.service';
import { DATABASE, type Database } from '../../database/database.types';
import { refreshTokens } from '../../database/schema';

export interface IssuedRefreshToken {
  id: string;
  token: string;
  expiresAt: Date;
}

/**
 * Opaque, rotating refresh tokens. Only a SHA-256 hash is stored: the tokens are
 * 384 random bits, so a fast hash is enough (bcrypt is for low-entropy passwords)
 * and it lets us look a token up by its hash.
 */
@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: AppConfig,
  ) {}

  async issue(userId: string, familyId: string = randomUUID()): Promise<IssuedRefreshToken> {
    const token = randomBytes(48).toString('base64url');
    const ttlDays = this.config.get('REFRESH_TOKEN_TTL_DAYS');
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    const [row] = await this.db
      .insert(refreshTokens)
      .values({ userId, familyId, tokenHash: hashToken(token), expiresAt })
      .returning({ id: refreshTokens.id });
    if (!row) throw new Error('Refresh token insert returned no row');
    return { id: row.id, token, expiresAt };
  }

  /** Revokes the presented token and returns its successor. Replaying a used token kills the family. */
  async rotate(rawToken: string): Promise<{ userId: string } & IssuedRefreshToken> {
    const [current] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashToken(rawToken)));
    if (!current) throw new UnauthorizedException('Refresh token is not recognised');

    if (current.revokedAt) {
      // Two tabs refreshing at the same moment present the same token; the loser just retries
      // with the cookie the winner set. Only an older replay is treated as theft.
      if (Date.now() - current.revokedAt.getTime() < this.reuseGraceMs()) {
        throw new UnauthorizedException('Refresh token was just rotated');
      }
      await this.revokeFamily(current.familyId);
      this.logger.warn(`Refresh token reuse detected for user ${current.userId}; family revoked`);
      throw new UnauthorizedException('Refresh token has already been used');
    }
    if (current.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Conditional update: if two requests race with the same token, only one wins.
    const revoked = await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, current.id), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    if (revoked.length === 0) throw new UnauthorizedException('Refresh token was just rotated');

    const next = await this.issue(current.userId, current.familyId);
    await this.db
      .update(refreshTokens)
      .set({ replacedById: next.id })
      .where(eq(refreshTokens.id, current.id));
    return { userId: current.userId, ...next };
  }

  private reuseGraceMs(): number {
    return this.config.get('REFRESH_REUSE_GRACE_SECONDS') * 1000;
  }

  async revoke(rawToken: string): Promise<void> {
    const [current] = await this.db
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashToken(rawToken)));
    if (current) await this.revokeFamily(current.familyId);
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
