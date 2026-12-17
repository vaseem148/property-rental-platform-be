import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt } from './columns';
import { viewingStatusEnum } from './enums';
import { listings } from './listings';
import { users } from './users';

export const viewings = pgTable(
  'viewings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: viewingStatusEnum('status').notNull().default('requested'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    /** Alternative time suggested by the agent while status is reschedule_proposed. */
    proposedAt: timestamp('proposed_at', { withTimezone: true }),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('viewings_tenant_idx').on(t.tenantId),
    index('viewings_agent_idx').on(t.agentId),
    index('viewings_listing_idx').on(t.listingId),
  ],
);

/** Append-only audit trail of every status change, shown as the viewing timeline. */
export const viewingEvents = pgTable(
  'viewing_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    viewingId: uuid('viewing_id')
      .notNull()
      .references(() => viewings.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: viewingStatusEnum('status').notNull(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('viewing_events_viewing_idx').on(t.viewingId)],
);

export type ViewingRow = typeof viewings.$inferSelect;
