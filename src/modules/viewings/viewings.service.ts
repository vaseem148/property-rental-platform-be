import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { ViewingStatus } from '../../common/constants/domain';
import type { AuthUser } from '../../common/types/auth-user';
import { DATABASE, type Database } from '../../database/database.types';
import { listings, users, viewingEvents, viewings } from '../../database/schema';
import type { CreateViewingDto, ViewingActionDto } from './dto/viewing.dto';
import {
  availableActions,
  transitionViewing,
  VIEWING_TRANSITIONS,
  type ViewingAction,
  type ViewingParty,
} from './viewing-state-machine';

export interface ViewingEventView {
  id: string;
  status: ViewingStatus;
  scheduledAt: string | null;
  note: string | null;
  actorName: string;
  createdAt: string;
}

export interface ViewingView {
  id: string;
  status: ViewingStatus;
  scheduledAt: string;
  proposedAt: string | null;
  note: string | null;
  createdAt: string;
  listing: { id: string; titleEn: string; titleAr: string; area: string; image: string | null };
  tenant: { id: string; name: string; phone: string | null };
  agent: { id: string; name: string; phone: string | null; agencyName: string | null };
  /** What the current user is allowed to do next. */
  actions: ViewingAction[];
  events: ViewingEventView[];
}

const OPEN_STATUSES: ViewingStatus[] = ['requested', 'approved', 'reschedule_proposed'];
const tenantUser = alias(users, 'tenant_user');
const agentUser = alias(users, 'agent_user');

@Injectable()
export class ViewingsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async request(tenant: AuthUser, dto: CreateViewingDto): Promise<ViewingView> {
    const scheduledAt = futureDate(dto.scheduledAt);
    const [listing] = await this.db.select().from(listings).where(eq(listings.id, dto.listingId));
    if (!listing || listing.status !== 'active')
      throw new NotFoundException('Listing is not available for viewings');

    const [open] = await this.db
      .select({ id: viewings.id })
      .from(viewings)
      .where(
        and(
          eq(viewings.listingId, listing.id),
          eq(viewings.tenantId, tenant.id),
          inArray(viewings.status, OPEN_STATUSES),
        ),
      );
    if (open)
      throw new ConflictException('You already have an open viewing request for this property');

    const id = await this.db.transaction(async (tx) => {
      const [viewing] = await tx
        .insert(viewings)
        .values({
          listingId: listing.id,
          tenantId: tenant.id,
          agentId: listing.agentId,
          scheduledAt,
          note: dto.note,
        })
        .returning({ id: viewings.id });
      if (!viewing) throw new Error('Viewing insert returned no row');
      await tx.insert(viewingEvents).values({
        viewingId: viewing.id,
        actorId: tenant.id,
        status: 'requested',
        scheduledAt,
        note: dto.note,
      });
      return viewing.id;
    });
    return this.get(tenant, id);
  }

  async list(user: AuthUser): Promise<ViewingView[]> {
    const participant =
      user.role === 'agent' ? eq(viewings.agentId, user.id) : eq(viewings.tenantId, user.id);
    const rows = await this.selectViewings().where(participant).orderBy(desc(viewings.updatedAt));
    return Promise.all(rows.map((row) => this.toView(row, user, false)));
  }

  async get(user: AuthUser, id: string): Promise<ViewingView> {
    const [row] = await this.selectViewings().where(eq(viewings.id, id));
    if (!row) throw new NotFoundException('Viewing not found');
    partyOf(user, row.viewing);
    return this.toView(row, user, true);
  }

  async act(user: AuthUser, id: string, dto: ViewingActionDto): Promise<ViewingView> {
    const [viewing] = await this.db.select().from(viewings).where(eq(viewings.id, id));
    if (!viewing) throw new NotFoundException('Viewing not found');

    const party = partyOf(user, viewing);
    if (!VIEWING_TRANSITIONS[dto.action].by.includes(party)) {
      throw new ForbiddenException(
        `Only the ${VIEWING_TRANSITIONS[dto.action].by.join(' or ')} can ${dto.action}`,
      );
    }
    const result = transitionViewing(viewing.status, dto.action, party);
    if (!result.ok) throw new ConflictException(result.reason);

    const changes: Partial<typeof viewings.$inferInsert> = { status: result.to };
    let eventTime: Date | null = viewing.scheduledAt;
    if (dto.action === 'propose') {
      if (!dto.scheduledAt)
        throw new BadRequestException('scheduledAt is required to propose a new time');
      changes.proposedAt = eventTime = futureDate(dto.scheduledAt);
    } else if (dto.action === 'accept') {
      changes.scheduledAt = eventTime = viewing.proposedAt ?? viewing.scheduledAt;
      changes.proposedAt = null;
    } else if (dto.action !== 'approve') {
      changes.proposedAt = null;
    }

    await this.db.transaction(async (tx) => {
      await tx.update(viewings).set(changes).where(eq(viewings.id, id));
      await tx.insert(viewingEvents).values({
        viewingId: id,
        actorId: user.id,
        status: result.to,
        scheduledAt: eventTime,
        note: dto.note,
      });
    });
    return this.get(user, id);
  }

  private selectViewings() {
    return this.db
      .select({
        viewing: viewings,
        listing: {
          id: listings.id,
          titleEn: listings.titleEn,
          titleAr: listings.titleAr,
          area: listings.area,
          images: listings.images,
        },
        tenant: { id: tenantUser.id, name: tenantUser.name, phone: tenantUser.phone },
        agent: {
          id: agentUser.id,
          name: agentUser.name,
          phone: agentUser.phone,
          agencyName: agentUser.agencyName,
        },
      })
      .from(viewings)
      .innerJoin(listings, eq(listings.id, viewings.listingId))
      .innerJoin(tenantUser, eq(tenantUser.id, viewings.tenantId))
      .innerJoin(agentUser, eq(agentUser.id, viewings.agentId))
      .$dynamic();
  }

  private async toView(
    row: Awaited<ReturnType<ViewingsService['selectViewings']>>[number],
    user: AuthUser,
    withEvents: boolean,
  ): Promise<ViewingView> {
    const { viewing, listing } = row;
    const events = withEvents ? await this.events(viewing.id) : [];
    return {
      id: viewing.id,
      status: viewing.status,
      scheduledAt: viewing.scheduledAt.toISOString(),
      proposedAt: viewing.proposedAt?.toISOString() ?? null,
      note: viewing.note,
      createdAt: viewing.createdAt.toISOString(),
      listing: {
        id: listing.id,
        titleEn: listing.titleEn,
        titleAr: listing.titleAr,
        area: listing.area,
        image: listing.images[0] ?? null,
      },
      tenant: row.tenant,
      agent: row.agent,
      actions: availableActions(viewing.status, partyOf(user, viewing)),
      events,
    };
  }

  private async events(viewingId: string): Promise<ViewingEventView[]> {
    const rows = await this.db
      .select({ event: viewingEvents, actorName: users.name })
      .from(viewingEvents)
      .innerJoin(users, eq(users.id, viewingEvents.actorId))
      .where(eq(viewingEvents.viewingId, viewingId))
      .orderBy(asc(viewingEvents.createdAt));
    return rows.map(({ event, actorName }) => ({
      id: event.id,
      status: event.status,
      scheduledAt: event.scheduledAt?.toISOString() ?? null,
      note: event.note,
      actorName,
      createdAt: event.createdAt.toISOString(),
    }));
  }
}

function partyOf(user: AuthUser, viewing: { tenantId: string; agentId: string }): ViewingParty {
  if (viewing.tenantId === user.id) return 'tenant';
  if (viewing.agentId === user.id) return 'agent';
  throw new ForbiddenException('You are not part of this viewing');
}

function futureDate(iso: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() < Date.now() + 15 * 60 * 1000) {
    throw new BadRequestException('Choose a time at least 15 minutes from now');
  }
  return date;
}
