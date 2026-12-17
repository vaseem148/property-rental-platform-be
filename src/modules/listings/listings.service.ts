import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, avg, count, desc, eq, min, ne, sql } from 'drizzle-orm';
import { paginate, type Paginated } from '../../common/dto/pagination.dto';
import type { AuthUser } from '../../common/types/auth-user';
import type { ListingFilters } from '../../common/types/listing-filters';
import { dubaiDay } from '../../common/utils/rent';
import { DATABASE, type Database } from '../../database/database.types';
import {
  conversations,
  favourites,
  type ListingRow,
  listings,
  listingViews,
  users,
  viewings,
} from '../../database/schema';
import type { CreateListingDto, UpdateListingDto } from './dto/listing-input.dto';
import {
  type ListingCard,
  type ListingDetail,
  toListingCard,
  toListingDetail,
} from './listing.mapper';
import { listingConditions, listingOrder } from './listing-query';

export interface AreaStats {
  area: string;
  listings: number;
  minRent: number;
  avgRent: number;
}

export interface AgentListing extends ListingCard {
  leads: number;
  viewings: number;
  submittedAt: string | null;
  reviewNote: string | null;
}

@Injectable()
export class ListingsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async search(filters: ListingFilters, page = 1, pageSize = 12): Promise<Paginated<ListingCard>> {
    const where = and(...listingConditions(filters));
    const [rows, totals] = await Promise.all([
      this.db
        .select()
        .from(listings)
        .where(where)
        .orderBy(...listingOrder(filters.sort))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ total: count() }).from(listings).where(where),
    ]);
    return paginate(rows.map(toListingCard), totals[0]?.total ?? 0, page, pageSize);
  }

  async featured(limit = 6): Promise<ListingCard[]> {
    const rows = await this.db
      .select()
      .from(listings)
      .where(eq(listings.status, 'active'))
      .orderBy(desc(listings.viewCount))
      .limit(limit);
    return rows.map(toListingCard);
  }

  async areaStats(): Promise<AreaStats[]> {
    const rows = await this.db
      .select({
        area: listings.area,
        listings: count(),
        minRent: min(listings.annualRent),
        avgRent: avg(listings.annualRent),
      })
      .from(listings)
      .where(eq(listings.status, 'active'))
      .groupBy(listings.area);
    return rows.map((r) => ({
      area: r.area,
      listings: r.listings,
      minRent: r.minRent ?? 0,
      avgRent: Math.round(Number(r.avgRent ?? 0)),
    }));
  }

  async similar(id: string, limit = 3): Promise<ListingCard[]> {
    const source = await this.findRow(id);
    const rows = await this.db
      .select()
      .from(listings)
      .where(
        and(eq(listings.status, 'active'), eq(listings.area, source.area), ne(listings.id, id)),
      )
      .orderBy(sql`abs(${listings.annualRent} - ${source.annualRent})`)
      .limit(limit);
    return rows.map(toListingCard);
  }

  /** Public detail page. Drafts are visible only to their agent and admins. */
  async getDetail(id: string, viewer?: AuthUser): Promise<ListingDetail> {
    const row = await this.findRow(id);
    const isOwner = viewer?.id === row.agentId;
    if (row.status === 'draft' && !isOwner && viewer?.role !== 'admin') {
      throw new NotFoundException('Listing not found');
    }
    if (row.status === 'active' && !isOwner) await this.recordView(row);
    return this.toDetail(row, viewer);
  }

  async listForAgent(agentId: string): Promise<AgentListing[]> {
    const rows = await this.db
      .select({
        listing: listings,
        leads:
          sql<number>`(select count(*) from ${conversations} where ${conversations.listingId} = ${listings.id})`.mapWith(
            Number,
          ),
        viewings:
          sql<number>`(select count(*) from ${viewings} where ${viewings.listingId} = ${listings.id})`.mapWith(
            Number,
          ),
      })
      .from(listings)
      .where(eq(listings.agentId, agentId))
      .orderBy(desc(listings.createdAt));
    return rows.map((r) => ({
      ...toListingCard(r.listing),
      leads: r.leads,
      viewings: r.viewings,
      submittedAt: r.listing.submittedAt?.toISOString() ?? null,
      reviewNote: r.listing.reviewNote,
    }));
  }

  async getForAgent(agent: AuthUser, id: string): Promise<ListingDetail> {
    return this.toDetail(await this.findOwned(agent, id), agent);
  }

  /** New listings start as drafts in the moderation queue. */
  async create(agentId: string, dto: CreateListingDto): Promise<ListingDetail> {
    const [row] = await this.db
      .insert(listings)
      .values({ ...dto, agentId, status: 'draft', submittedAt: new Date() })
      .returning();
    if (!row) throw new Error('Listing insert returned no row');
    return this.toDetail(row);
  }

  async update(agent: AuthUser, id: string, dto: UpdateListingDto): Promise<ListingDetail> {
    const existing = await this.findOwned(agent, id);
    // Editing a draft (including a rejected one) puts it back in the moderation queue.
    const resubmit =
      existing.status === 'draft' ? { submittedAt: new Date(), reviewNote: null } : {};
    const [row] = await this.db
      .update(listings)
      .set({ ...dto, ...resubmit })
      .where(eq(listings.id, id))
      .returning();
    if (!row) throw new NotFoundException('Listing not found');
    return this.toDetail(row);
  }

  async setStatus(
    agent: AuthUser,
    id: string,
    status: 'active' | 'rented',
  ): Promise<ListingDetail> {
    const existing = await this.findOwned(agent, id);
    if (!existing.publishedAt) {
      throw new ForbiddenException('A listing must be approved by an admin before it can go live');
    }
    const [row] = await this.db
      .update(listings)
      .set({ status })
      .where(eq(listings.id, id))
      .returning();
    if (!row) throw new NotFoundException('Listing not found');
    return this.toDetail(row);
  }

  async remove(agent: AuthUser, id: string): Promise<void> {
    await this.findOwned(agent, id);
    await this.db.delete(listings).where(eq(listings.id, id));
  }

  async findRow(id: string): Promise<ListingRow> {
    const [row] = await this.db.select().from(listings).where(eq(listings.id, id));
    if (!row) throw new NotFoundException('Listing not found');
    return row;
  }

  private async findOwned(user: AuthUser, id: string): Promise<ListingRow> {
    const row = await this.findRow(id);
    if (row.agentId !== user.id && user.role !== 'admin') {
      throw new ForbiddenException('You can only manage your own listings');
    }
    return row;
  }

  private async toDetail(row: ListingRow, viewer?: AuthUser): Promise<ListingDetail> {
    const [agent] = await this.db.select().from(users).where(eq(users.id, row.agentId));
    if (!agent) throw new NotFoundException('Listing agent not found');
    let isFavourite = false;
    if (viewer) {
      const [fav] = await this.db
        .select({ listingId: favourites.listingId })
        .from(favourites)
        .where(and(eq(favourites.userId, viewer.id), eq(favourites.listingId, row.id)));
      isFavourite = Boolean(fav);
    }
    return toListingDetail(row, agent, isFavourite);
  }

  private async recordView(row: ListingRow): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(listingViews)
        .values({ listingId: row.id, day: dubaiDay(), views: 1 })
        .onConflictDoUpdate({
          target: [listingViews.listingId, listingViews.day],
          set: { views: sql`${listingViews.views} + 1` },
        });
      await tx
        .update(listings)
        // Keep updatedAt untouched: a page view is not an edit.
        .set({ viewCount: sql`${listings.viewCount} + 1`, updatedAt: sql`${listings.updatedAt}` })
        .where(eq(listings.id, row.id));
    });
    row.viewCount += 1;
  }
}
