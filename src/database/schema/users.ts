import { boolean, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, textArray } from './columns';
import { userRoleEnum } from './enums';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  role: userRoleEnum('role').notNull().default('tenant'),
  phone: varchar('phone', { length: 32 }),
  agencyName: varchar('agency_name', { length: 120 }),
  avatarUrl: text('avatar_url'),
  languages: textArray('languages'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
});

/**
 * Opaque refresh tokens are stored as SHA-256 hashes. Every login starts a new
 * token family; each refresh revokes the presented token and issues its successor
 * in the same family, so replaying a revoked token can revoke the whole family.
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    familyId: uuid('family_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedById: uuid('replaced_by_id'),
    createdAt: createdAt(),
  },
  (t) => [index('refresh_tokens_family_idx').on(t.familyId)],
);

export type UserRow = typeof users.$inferSelect;
