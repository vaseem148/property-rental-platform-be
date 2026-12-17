import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, textArray } from './columns';
import { listingStatusEnum, propertyTypeEnum } from './enums';
import { users } from './users';

export const listings = pgTable(
  'listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    titleEn: varchar('title_en', { length: 160 }).notNull(),
    titleAr: varchar('title_ar', { length: 160 }).notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionAr: text('description_ar').notNull(),
    type: propertyTypeEnum('type').notNull(),
    bedrooms: integer('bedrooms').notNull(),
    bathrooms: integer('bathrooms').notNull(),
    sizeSqft: integer('size_sqft').notNull(),
    annualRent: integer('annual_rent').notNull(),
    cheques: integer('cheques').notNull(),
    furnished: boolean('furnished').notNull().default(false),
    petsAllowed: boolean('pets_allowed').notNull().default(false),
    amenities: textArray('amenities'),
    area: varchar('area', { length: 64 }).notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    metroStation: varchar('metro_station', { length: 80 }),
    metroDistanceM: integer('metro_distance_m'),
    images: textArray('images'),
    status: listingStatusEnum('status').notNull().default('draft'),
    /** Set when an agent submits a draft for moderation; cleared when an admin rejects it. */
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    viewCount: integer('view_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('listings_status_area_idx').on(t.status, t.area),
    index('listings_status_rent_idx').on(t.status, t.annualRent),
    index('listings_agent_idx').on(t.agentId),
    check('listings_cheques_check', sql`${t.cheques} in (1, 2, 4, 6, 12)`),
    check('listings_bedrooms_check', sql`${t.bedrooms} >= 0`),
  ],
);

/** One row per listing per Dubai calendar day; feeds the agent analytics charts. */
export const listingViews = pgTable(
  'listing_views',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    views: integer('views').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.day] })],
);

export type ListingRow = typeof listings.$inferSelect;
export type NewListingRow = typeof listings.$inferInsert;
