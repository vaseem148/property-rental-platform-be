import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, sql, sum } from 'drizzle-orm';
import { dubaiDay } from '../../common/utils/rent';
import { DATABASE, type Database } from '../../database/database.types';
import { conversations, listings, listingViews, viewings } from '../../database/schema';

export interface DailyPoint {
  date: string;
  views: number;
  leads: number;
}

export interface ListingPerformance {
  listingId: string;
  titleEn: string;
  titleAr: string;
  status: string;
  views: number;
  leads: number;
}

export interface AgentAnalytics {
  days: number;
  totals: {
    listings: number;
    active: number;
    drafts: number;
    rented: number;
    views: number;
    leads: number;
    pendingViewings: number;
  };
  series: DailyPoint[];
  perListing: ListingPerformance[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Dubai is UTC+4 all year (no DST), so a fixed offset gives the local calendar day. */
const dubaiDate = (column: typeof conversations.createdAt | typeof viewings.createdAt) =>
  sql<string>`to_char(${column} + interval '4 hours', 'YYYY-MM-DD')`;

@Injectable()
export class AnalyticsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Leads = new conversations + new viewing requests. */
  async forAgent(agentId: string, days: number, listingId?: string): Promise<AgentAnalytics> {
    const since = new Date(Date.now() - (days - 1) * DAY_MS);
    const sinceDay = dubaiDay(since);
    const scope = (column: typeof conversations.listingId | typeof viewings.listingId) =>
      listingId ? eq(column, listingId) : undefined;

    const [viewsByDay, conversationsByDay, viewingsByDay, perListing, statusCounts, pending] =
      await Promise.all([
        this.db
          .select({ day: listingViews.day, views: sum(listingViews.views).mapWith(Number) })
          .from(listingViews)
          .innerJoin(listings, eq(listings.id, listingViews.listingId))
          .where(
            and(
              eq(listings.agentId, agentId),
              gte(listingViews.day, sinceDay),
              listingId ? eq(listingViews.listingId, listingId) : undefined,
            ),
          )
          .groupBy(listingViews.day),
        this.db
          .select({ day: dubaiDate(conversations.createdAt), total: count() })
          .from(conversations)
          .where(
            and(
              eq(conversations.agentId, agentId),
              gte(conversations.createdAt, since),
              scope(conversations.listingId),
            ),
          )
          .groupBy(dubaiDate(conversations.createdAt)),
        this.db
          .select({ day: dubaiDate(viewings.createdAt), total: count() })
          .from(viewings)
          .where(
            and(
              eq(viewings.agentId, agentId),
              gte(viewings.createdAt, since),
              scope(viewings.listingId),
            ),
          )
          .groupBy(dubaiDate(viewings.createdAt)),
        this.db
          .select({
            listingId: listings.id,
            titleEn: listings.titleEn,
            titleAr: listings.titleAr,
            status: listings.status,
            views:
              sql<number>`coalesce((select sum(${listingViews.views}) from ${listingViews} where ${listingViews.listingId} = ${listings.id} and ${listingViews.day} >= ${sinceDay}), 0)`.mapWith(
                Number,
              ),
            leads:
              sql<number>`(select count(*) from ${conversations} where ${conversations.listingId} = ${listings.id} and ${conversations.createdAt} >= ${since.toISOString()})
              + (select count(*) from ${viewings} where ${viewings.listingId} = ${listings.id} and ${viewings.createdAt} >= ${since.toISOString()})`.mapWith(
                Number,
              ),
          })
          .from(listings)
          .where(eq(listings.agentId, agentId)),
        this.db
          .select({
            status: listings.status,
            total: count(),
            views: sum(listings.viewCount).mapWith(Number),
          })
          .from(listings)
          .where(eq(listings.agentId, agentId))
          .groupBy(listings.status),
        this.db
          .select({ total: count() })
          .from(viewings)
          .where(and(eq(viewings.agentId, agentId), eq(viewings.status, 'requested'))),
      ]);

    const byStatus = (status: string) => statusCounts.find((s) => s.status === status)?.total ?? 0;
    const series = Array.from({ length: days }, (_, i) => {
      const date = dubaiDay(new Date(since.getTime() + i * DAY_MS));
      const leads =
        (conversationsByDay.find((r) => r.day === date)?.total ?? 0) +
        (viewingsByDay.find((r) => r.day === date)?.total ?? 0);
      return { date, views: viewsByDay.find((r) => r.day === date)?.views ?? 0, leads };
    });

    return {
      days,
      totals: {
        listings: statusCounts.reduce((acc, s) => acc + s.total, 0),
        active: byStatus('active'),
        drafts: byStatus('draft'),
        rented: byStatus('rented'),
        views: statusCounts.reduce((acc, s) => acc + (s.views ?? 0), 0),
        leads: series.reduce((acc, p) => acc + p.leads, 0),
        pendingViewings: pending[0]?.total ?? 0,
      },
      series,
      perListing: perListing.sort((a, b) => b.views - a.views),
    };
  }
}
