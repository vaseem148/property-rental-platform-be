import bcrypt from 'bcryptjs';
import { count, eq } from 'drizzle-orm';
import { findArea } from '../../common/constants/areas';
import type { Amenity, PropertyType, ViewingStatus } from '../../common/constants/domain';
import { dubaiDay } from '../../common/utils/rent';
import type { Database } from '../database.types';
import {
  conversations,
  favourites,
  listings,
  listingViews,
  messages,
  type NewListingRow,
  savedSearches,
  users,
  viewingEvents,
  viewings,
} from '../schema';
import {
  BEDROOMS,
  KITCHENS,
  LIVING_ROOMS,
  TOWNHOUSE_EXTERIORS,
  TOWERS,
  VILLA_EXTERIORS,
} from './images';
import { createRandom } from './random';
import {
  DEMO_PASSWORD,
  LISTING_AGENT_KEYS,
  LISTINGS,
  type ListingBlueprint,
  SAMPLE_CONVERSATIONS,
  SEED_USERS,
  STATION_NAMES_AR,
} from './seed-data';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedSummary {
  users: number;
  listings: number;
  conversations: number;
  viewings: number;
}

export async function isDatabaseEmpty(db: Database): Promise<boolean> {
  const [row] = await db.select({ total: count() }).from(users);
  return (row?.total ?? 0) === 0;
}

/** Inserts the demo dataset. Deterministic, so every fresh database looks the same. */
export async function seedDatabase(db: Database, now: Date = new Date()): Promise<SeedSummary> {
  const random = createRandom(2026);
  const daysAgo = (days: number, hour = 10) => {
    const date = new Date(now.getTime() - days * DAY_MS);
    date.setUTCHours(hour - 4, random.int(0, 59), 0, 0); // hour in Dubai time
    return date;
  };

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const insertedUsers = await db
    .insert(users)
    .values(
      SEED_USERS.map((u) => ({
        email: u.email,
        name: u.name,
        role: u.role,
        phone: u.phone,
        agencyName: u.agencyName,
        languages: u.languages ?? [],
        passwordHash,
        createdAt: daysAgo(90),
      })),
    )
    .returning({ id: users.id, email: users.email });
  const userId = (key: string): string => {
    const email = SEED_USERS.find((u) => u.key === key)?.email;
    const id = insertedUsers.find((u) => u.email === email)?.id;
    if (!id) throw new Error(`Unknown seed user ${key}`);
    return id;
  };

  const listingRows: NewListingRow[] = LISTINGS.map((blueprint, index) => {
    const area = findArea(blueprint.area);
    if (!area) throw new Error(`Unknown area ${blueprint.area}`);
    const createdAt = daysAgo(55 - index, 9 + (index % 8));
    const isPublished = blueprint.status !== 'draft';
    return {
      agentId: userId(LISTING_AGENT_KEYS[index % LISTING_AGENT_KEYS.length] ?? 'agent'),
      titleEn: blueprint.titleEn,
      titleAr: blueprint.titleAr,
      descriptionEn: describeEn(blueprint, area.nameEn),
      descriptionAr: describeAr(blueprint, area.nameAr),
      type: blueprint.type,
      bedrooms: blueprint.bedrooms,
      bathrooms: blueprint.bathrooms,
      sizeSqft: blueprint.sizeSqft,
      annualRent: blueprint.annualRent,
      cheques: blueprint.cheques,
      furnished: blueprint.furnished,
      petsAllowed: blueprint.petsAllowed,
      amenities: blueprint.amenities,
      area: blueprint.area,
      // ~±1 km jitter around the community centre so markers do not stack.
      lat: round(random.jitter(area.lat, 0.008)),
      lng: round(random.jitter(area.lng, 0.008)),
      metroStation: blueprint.metro?.station ?? null,
      metroDistanceM: blueprint.metro?.distanceM ?? null,
      images: pickImages(blueprint.type, index),
      status: blueprint.status ?? 'active',
      submittedAt: blueprint.pendingReview ? daysAgo(1) : isPublished ? createdAt : null,
      reviewNote: blueprint.rejectedNote ?? null,
      publishedAt: isPublished ? new Date(createdAt.getTime() + DAY_MS) : null,
      createdAt,
    };
  });
  const insertedListings = await db
    .insert(listings)
    .values(listingRows)
    .returning({ id: listings.id, agentId: listings.agentId, status: listings.status });
  const listing = (index: number) => {
    const row = insertedListings[index];
    if (!row) throw new Error(`Unknown seed listing ${index}`);
    return row;
  };

  // Thirty days of traffic so the analytics charts have something to show.
  const viewRows: { listingId: string; day: string; views: number }[] = [];
  insertedListings.forEach((row, index) => {
    if (row.status === 'draft') return;
    const popularity = 1 + (LISTINGS.length - index) / LISTINGS.length;
    for (let d = 29; d >= 0; d--) {
      const day = new Date(now.getTime() - d * DAY_MS);
      const weekend = [5, 6].includes(day.getUTCDay()) ? 1.4 : 1;
      viewRows.push({
        listingId: row.id,
        day: dubaiDay(day),
        views: Math.round(random.int(3, 18) * popularity * weekend),
      });
    }
  });
  await db.insert(listingViews).values(viewRows);
  for (const row of insertedListings) {
    const total = viewRows
      .filter((v) => v.listingId === row.id)
      .reduce((sum, v) => sum + v.views, 0);
    await db.update(listings).set({ viewCount: total }).where(eq(listings.id, row.id));
  }

  const conversationCount = await seedConversations(db, { userId, listing, daysAgo, random });
  const viewingCount = await seedViewings(db, { userId, listing, daysAgo, now, random });

  const tenantId = userId('tenant');
  await db
    .insert(favourites)
    .values([1, 4, 20, 37].map((index) => ({ userId: tenantId, listingId: listing(index).id })));
  await db.insert(savedSearches).values([
    {
      userId: tenantId,
      name: 'Marina 1BR near metro',
      filters: { area: 'dubai-marina', bedrooms: 1, nearMetro: true, maxPrice: 120000 },
    },
    {
      userId: tenantId,
      name: 'Family villas, pets OK',
      filters: { type: 'villa', minBedrooms: 4, petsAllowed: true },
    },
  ]);

  return {
    users: insertedUsers.length,
    listings: insertedListings.length,
    conversations: conversationCount,
    viewings: viewingCount,
  };
}

interface SeedContext {
  userId: (key: string) => string;
  listing: (index: number) => { id: string; agentId: string };
  daysAgo: (days: number, hour?: number) => Date;
  random: ReturnType<typeof createRandom>;
}

async function seedConversations(db: Database, ctx: SeedContext): Promise<number> {
  const threads: {
    tenantKey: string;
    listingIndex: number;
    lines: [string, string][];
    startDaysAgo: number;
  }[] = SAMPLE_CONVERSATIONS.map((c, i) => ({ ...c, startDaysAgo: 2 + i }));

  // Lighter background enquiries spread across the month (they count as leads).
  const enquiries = [
    'Is this still available?',
    'Can the landlord accept 4 cheques?',
    'Is chiller included in the rent?',
    'Could I arrange a video viewing?',
  ];
  const tenantKeys = ['tenant2', 'tenant3', 'tenant4'];
  const used = new Set(threads.map((t) => `${t.tenantKey}:${t.listingIndex}`));
  for (let i = 0; i < 18; i++) {
    const listingIndex = (i * 7) % LISTINGS.length;
    const tenantKey = tenantKeys[i % tenantKeys.length] ?? 'tenant2';
    const blueprint = LISTINGS[listingIndex];
    if (!blueprint || blueprint.status === 'draft' || used.has(`${tenantKey}:${listingIndex}`))
      continue;
    used.add(`${tenantKey}:${listingIndex}`);
    threads.push({
      tenantKey,
      listingIndex,
      lines: [['tenant', ctx.random.pick(enquiries)]],
      startDaysAgo: ctx.random.int(5, 29),
    });
  }

  for (const thread of threads) {
    const { id: listingId, agentId } = ctx.listing(thread.listingIndex);
    const tenantId = ctx.userId(thread.tenantKey);
    const startedAt = ctx.daysAgo(thread.startDaysAgo, 11);
    const sent = thread.lines.map(([sender, body], i) => ({
      senderId: sender === 'agent' ? agentId : tenantId,
      body,
      createdAt: new Date(startedAt.getTime() + i * 47 * 60 * 1000),
    }));
    const lastMessageAt = sent[sent.length - 1]?.createdAt ?? startedAt;
    const [conversation] = await db
      .insert(conversations)
      .values({ listingId, tenantId, agentId, createdAt: startedAt, lastMessageAt })
      .returning({ id: conversations.id });
    if (!conversation) continue;
    // Older threads have been read; the newest tenant message stays unread for the agent badge.
    await db.insert(messages).values(
      sent.map((m, i) => ({
        ...m,
        conversationId: conversation.id,
        readAt: thread.startDaysAgo > 3 || i < sent.length - 1 ? m.createdAt : null,
      })),
    );
  }
  return threads.length;
}

async function seedViewings(db: Database, ctx: SeedContext & { now: Date }): Promise<number> {
  const inDays = (days: number, hour: number) => {
    const date = new Date(ctx.now.getTime() + days * 24 * 60 * 60 * 1000);
    date.setUTCHours(hour - 4, 0, 0, 0);
    return date;
  };
  const plans: {
    tenantKey: string;
    listingIndex: number;
    status: ViewingStatus;
    scheduledAt: Date;
    proposedAt?: Date;
    createdDaysAgo: number;
    note?: string;
  }[] = [
    {
      tenantKey: 'tenant',
      listingIndex: 12,
      status: 'requested',
      scheduledAt: inDays(3, 17),
      createdDaysAgo: 1,
      note: 'After work if possible.',
    },
    {
      tenantKey: 'tenant',
      listingIndex: 18,
      status: 'approved',
      scheduledAt: inDays(5, 11),
      createdDaysAgo: 4,
    },
    {
      tenantKey: 'tenant',
      listingIndex: 4,
      status: 'reschedule_proposed',
      scheduledAt: inDays(2, 10),
      proposedAt: inDays(4, 16),
      createdDaysAgo: 2,
    },
    {
      tenantKey: 'tenant2',
      listingIndex: 0,
      status: 'requested',
      scheduledAt: inDays(1, 18),
      createdDaysAgo: 0,
    },
    {
      tenantKey: 'tenant3',
      listingIndex: 9,
      status: 'declined',
      scheduledAt: inDays(-3, 12),
      createdDaysAgo: 9,
      note: 'Can I bring my dog?',
    },
  ];
  for (let i = 0; i < 12; i++) {
    plans.push({
      tenantKey: ['tenant2', 'tenant3', 'tenant4'][i % 3] ?? 'tenant2',
      listingIndex: (i * 3) % 30,
      status: i % 4 === 0 ? 'cancelled' : 'approved',
      scheduledAt: inDays(-ctx.random.int(1, 20), 10 + (i % 8)),
      createdDaysAgo: ctx.random.int(6, 29),
    });
  }

  let created = 0;
  for (const plan of plans) {
    const blueprint = LISTINGS[plan.listingIndex];
    if (!blueprint || blueprint.status === 'draft') continue;
    const { id: listingId, agentId } = ctx.listing(plan.listingIndex);
    const tenantId = ctx.userId(plan.tenantKey);
    const createdAt = ctx.daysAgo(plan.createdDaysAgo, 9);
    const [viewing] = await db
      .insert(viewings)
      .values({
        listingId,
        tenantId,
        agentId,
        status: plan.status,
        scheduledAt: plan.scheduledAt,
        proposedAt: plan.proposedAt ?? null,
        note: plan.note ?? null,
        createdAt,
      })
      .returning({ id: viewings.id });
    if (!viewing) continue;
    created++;

    const events: (typeof viewingEvents.$inferInsert)[] = [
      {
        viewingId: viewing.id,
        actorId: tenantId,
        status: 'requested',
        scheduledAt: plan.scheduledAt,
        note: plan.note,
        createdAt,
      },
    ];
    if (plan.status !== 'requested') {
      events.push({
        viewingId: viewing.id,
        actorId: plan.status === 'cancelled' ? tenantId : agentId,
        status: plan.status,
        scheduledAt: plan.proposedAt ?? plan.scheduledAt,
        createdAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1000),
      });
    }
    await db.insert(viewingEvents).values(events);
  }
  return created;
}

const pickImages = (type: PropertyType, index: number): string[] => {
  const at = <T>(items: readonly T[], offset: number): T => items[(index + offset) % items.length];
  if (type === 'villa')
    return [at(VILLA_EXTERIORS, 0), at(LIVING_ROOMS, 0), at(BEDROOMS, 0), at(KITCHENS, 0)];
  if (type === 'townhouse')
    return [at(TOWNHOUSE_EXTERIORS, 0), at(LIVING_ROOMS, 3), at(BEDROOMS, 2), at(KITCHENS, 1)];
  if (type === 'penthouse')
    return [at(LIVING_ROOMS, 5), at(BEDROOMS, 4), at(KITCHENS, 2), at(TOWERS, 0)];
  return [at(LIVING_ROOMS, 0), at(BEDROOMS, 1), at(KITCHENS, 0), at(TOWERS, 1)];
};

const round = (value: number) => Math.round(value * 1e6) / 1e6;

const formatNumber = (value: number) => value.toLocaleString('en-US');

const TYPE_LABELS_EN: Record<PropertyType, string> = {
  apartment: 'apartment',
  villa: 'villa',
  townhouse: 'townhouse',
  studio: 'studio',
  penthouse: 'penthouse',
};

const AMENITY_LABELS_EN: Record<Amenity, string> = {
  pool: 'a shared pool',
  private_pool: 'a private pool',
  gym: 'a gym',
  balcony: 'a balcony',
  sea_view: 'sea views',
  beach_access: 'beach access',
  covered_parking: 'covered parking',
  concierge: '24-hour concierge',
  security: 'round-the-clock security',
  maids_room: 'a maid’s room',
  study: 'a study',
  private_garden: 'a private garden',
  kids_play_area: 'a children’s play area',
  bbq_area: 'a barbecue area',
  pets_park: 'a pet park',
  built_in_wardrobes: 'built-in wardrobes',
  central_ac: 'central A/C',
};

const AMENITY_LABELS_AR: Record<Amenity, string> = {
  pool: 'مسبح مشترك',
  private_pool: 'مسبح خاص',
  gym: 'صالة رياضية',
  balcony: 'شرفة',
  sea_view: 'إطلالة بحرية',
  beach_access: 'وصول إلى الشاطئ',
  covered_parking: 'موقف مغطى',
  concierge: 'خدمة كونسيرج',
  security: 'أمن على مدار الساعة',
  maids_room: 'غرفة خادمة',
  study: 'غرفة مكتب',
  private_garden: 'حديقة خاصة',
  kids_play_area: 'منطقة ألعاب للأطفال',
  bbq_area: 'منطقة شواء',
  pets_park: 'حديقة للحيوانات الأليفة',
  built_in_wardrobes: 'خزائن مدمجة',
  central_ac: 'تكييف مركزي',
};

const listJoin = (items: string[], and: string) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;

function describeEn(b: ListingBlueprint, areaName: string): string {
  const rooms = b.bedrooms === 0 ? '' : `${b.bedrooms}-bedroom `;
  const metro = b.metro
    ? `${b.metro.station} metro station is about ${Math.max(1, Math.round(b.metro.distanceM / 80))} minutes away on foot (${formatNumber(b.metro.distanceM)} m).`
    : 'There is no metro station within walking distance; the community is well served by buses and taxis.';
  const amenities = listJoin(
    b.amenities.map((a) => AMENITY_LABELS_EN[a]),
    'and',
  );
  return [
    `${b.highlightEn}.`,
    `This ${rooms}${TYPE_LABELS_EN[b.type]} in ${areaName} has ${b.bathrooms} bathroom${b.bathrooms > 1 ? 's' : ''} and ${formatNumber(b.sizeSqft)} sq ft of living space, ${b.furnished ? 'fully furnished and ready to move into' : 'offered unfurnished so you can make it your own'}.`,
    metro,
    `Residents enjoy ${amenities}.`,
    `Annual rent is AED ${formatNumber(b.annualRent)}, payable in ${b.cheques} cheque${b.cheques > 1 ? 's' : ''}.${b.petsAllowed ? ' Pets are welcome.' : ''}`,
  ].join(' ');
}

const TYPE_LABELS_AR: Record<PropertyType, { label: string; feminine: boolean }> = {
  apartment: { label: 'شقة', feminine: true },
  villa: { label: 'فيلا', feminine: true },
  townhouse: { label: 'تاون هاوس', feminine: false },
  studio: { label: 'استوديو', feminine: false },
  penthouse: { label: 'بنتهاوس', feminine: false },
};

function describeAr(b: ListingBlueprint, areaName: string): string {
  const { label, feminine } = TYPE_LABELS_AR[b.type];
  const rooms =
    b.bedrooms === 0
      ? ''
      : b.bedrooms === 1
        ? ' بغرفة نوم واحدة'
        : b.bedrooms === 2
          ? ' بغرفتي نوم'
          : ` بـ${b.bedrooms} غرف نوم`;
  const furnished = b.furnished
    ? feminine
      ? 'مفروشة بالكامل وجاهزة للسكن'
      : 'مفروش بالكامل وجاهز للسكن'
    : feminine
      ? 'غير مفروشة'
      : 'غير مفروش';
  const metro = b.metro
    ? `تبعد محطة مترو ${STATION_NAMES_AR[b.metro.station] ?? b.metro.station} نحو ${b.metro.distanceM} متر سيراً على الأقدام.`
    : 'لا توجد محطة مترو على مسافة مشي، والمنطقة مخدومة جيداً بالحافلات وسيارات الأجرة.';
  const amenities = b.amenities.map((a) => AMENITY_LABELS_AR[a]).join('، ');
  return [
    `${label}${rooms} في ${areaName} بمساحة ${b.sizeSqft} قدم مربع و${b.bathrooms} حمامات، ${furnished}.`,
    metro,
    `تشمل المرافق: ${amenities}.`,
    `الإيجار السنوي ${formatNumber(b.annualRent)} درهم يُدفع على ${b.cheques} ${b.cheques > 2 ? 'شيكات' : 'شيك'}.${b.petsAllowed ? ' يُسمح بالحيوانات الأليفة.' : ''}`,
  ].join(' ');
}
