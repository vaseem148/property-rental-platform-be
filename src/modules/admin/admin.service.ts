import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, isNotNull, or, type SQL, sql } from 'drizzle-orm';
import { paginate, type Paginated } from '../../common/dto/pagination.dto';
import { DATABASE, type Database } from '../../database/database.types';
import { conversations, listings, messages, users, viewings } from '../../database/schema';
import { RefreshTokenService } from '../auth/refresh-token.service';
import { type ListingCard, toListingCard } from '../listings/listing.mapper';
import { type PublicUser, toPublicUser } from '../users/user.mapper';
import type { AdminListingsQueryDto, AdminUsersQueryDto, UpdateUserDto } from './dto/admin.dto';

export interface AdminListing extends ListingCard {
  agent: { id: string; name: string; agencyName: string | null };
  submittedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface AdminUser extends PublicUser {
  listings: number;
}

export interface PlatformStats {
  users: { total: number; tenants: number; agents: number; admins: number };
  listings: { total: number; active: number; draft: number; rented: number; pendingReview: number };
  viewings: { total: number; requested: number; approved: number };
  conversations: number;
  messages: number;
  byArea: { area: string; listings: number; avgRent: number }[];
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  async stats(): Promise<PlatformStats> {
    const [
      roleCounts,
      statusCounts,
      [pending],
      viewingCounts,
      [conversationTotal],
      [messageTotal],
      byArea,
    ] = await Promise.all([
      this.db.select({ role: users.role, total: count() }).from(users).groupBy(users.role),
      this.db
        .select({ status: listings.status, total: count() })
        .from(listings)
        .groupBy(listings.status),
      this.db.select({ total: count() }).from(listings).where(pendingReview()),
      this.db
        .select({ status: viewings.status, total: count() })
        .from(viewings)
        .groupBy(viewings.status),
      this.db.select({ total: count() }).from(conversations),
      this.db.select({ total: count() }).from(messages),
      this.db
        .select({
          area: listings.area,
          listings: count(),
          avgRent: sql<number>`round(avg(${listings.annualRent}))`.mapWith(Number),
        })
        .from(listings)
        .where(eq(listings.status, 'active'))
        .groupBy(listings.area)
        .orderBy(desc(count())),
    ]);
    const role = (r: string) => roleCounts.find((c) => c.role === r)?.total ?? 0;
    const status = (s: string) => statusCounts.find((c) => c.status === s)?.total ?? 0;
    const viewing = (s: string) => viewingCounts.find((c) => c.status === s)?.total ?? 0;
    return {
      users: {
        total: roleCounts.reduce((a, c) => a + c.total, 0),
        tenants: role('tenant'),
        agents: role('agent'),
        admins: role('admin'),
      },
      listings: {
        total: statusCounts.reduce((a, c) => a + c.total, 0),
        active: status('active'),
        draft: status('draft'),
        rented: status('rented'),
        pendingReview: pending?.total ?? 0,
      },
      viewings: {
        total: viewingCounts.reduce((a, c) => a + c.total, 0),
        requested: viewing('requested'),
        approved: viewing('approved'),
      },
      conversations: conversationTotal?.total ?? 0,
      messages: messageTotal?.total ?? 0,
      byArea,
    };
  }

  async listings(query: AdminListingsQueryDto): Promise<Paginated<AdminListing>> {
    const where =
      query.status === 'pending'
        ? pendingReview()
        : query.status === 'all'
          ? undefined
          : eq(listings.status, query.status);
    const order = query.status === 'pending' ? asc(listings.submittedAt) : desc(listings.createdAt);
    const [rows, [total]] = await Promise.all([
      this.db
        .select({
          listing: listings,
          agent: { id: users.id, name: users.name, agencyName: users.agencyName },
        })
        .from(listings)
        .innerJoin(users, eq(users.id, listings.agentId))
        .where(where)
        .orderBy(order)
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(listings).where(where),
    ]);
    const items = rows.map(({ listing, agent }) => ({
      ...toListingCard(listing),
      agent,
      submittedAt: listing.submittedAt?.toISOString() ?? null,
      reviewNote: listing.reviewNote,
      createdAt: listing.createdAt.toISOString(),
    }));
    return paginate(items, total?.total ?? 0, query.page, query.pageSize);
  }

  async approve(id: string): Promise<void> {
    const listing = await this.findListing(id);
    if (listing.status !== 'draft') throw new BadRequestException('Only drafts can be approved');
    await this.db
      .update(listings)
      .set({ status: 'active', reviewNote: null, publishedAt: listing.publishedAt ?? new Date() })
      .where(eq(listings.id, id));
  }

  /** Sends the draft back to the agent with a note; it leaves the queue until resubmitted. */
  async reject(id: string, reason: string): Promise<void> {
    const listing = await this.findListing(id);
    if (listing.status !== 'draft') throw new BadRequestException('Only drafts can be rejected');
    await this.db
      .update(listings)
      .set({ submittedAt: null, reviewNote: reason })
      .where(eq(listings.id, id));
  }

  async users(query: AdminUsersQueryDto): Promise<Paginated<AdminUser>> {
    const filters: SQL[] = [];
    if (query.role) filters.push(eq(users.role, query.role));
    if (query.q?.trim()) {
      const pattern = `%${query.q.trim()}%`;
      const match = or(ilike(users.name, pattern), ilike(users.email, pattern));
      if (match) filters.push(match);
    }
    const where = and(...filters);
    const [rows, [total]] = await Promise.all([
      this.db
        .select({
          user: users,
          listings:
            sql<number>`(select count(*) from ${listings} where ${listings.agentId} = ${users.id})`.mapWith(
              Number,
            ),
        })
        .from(users)
        .where(where)
        .orderBy(asc(users.role), asc(users.name))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    const items = rows.map((r) => ({ ...toPublicUser(r.user), listings: r.listings }));
    return paginate(items, total?.total ?? 0, query.page, query.pageSize);
  }

  async updateUser(adminId: string, id: string, dto: UpdateUserDto): Promise<PublicUser> {
    if (adminId === id) throw new BadRequestException('You cannot change your own role or status');
    const [user] = await this.db.update(users).set(dto).where(eq(users.id, id)).returning();
    if (!user) throw new NotFoundException('User not found');
    // Deactivation takes effect at the next refresh (access tokens live 15 minutes at most).
    if (dto.isActive === false) await this.refreshTokens.revokeAllForUser(id);
    return toPublicUser(user);
  }

  private async findListing(id: string) {
    const [listing] = await this.db.select().from(listings).where(eq(listings.id, id));
    if (!listing) throw new NotFoundException('Listing not found');
    return listing;
  }
}

const pendingReview = () => and(eq(listings.status, 'draft'), isNotNull(listings.submittedAt));
