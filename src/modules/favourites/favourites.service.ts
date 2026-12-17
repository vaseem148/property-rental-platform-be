import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.types';
import { favourites, listings } from '../../database/schema';
import { type ListingCard, toListingCard } from '../listings/listing.mapper';

@Injectable()
export class FavouritesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(userId: string): Promise<ListingCard[]> {
    const rows = await this.db
      .select({ listing: listings })
      .from(favourites)
      .innerJoin(listings, eq(listings.id, favourites.listingId))
      .where(eq(favourites.userId, userId))
      .orderBy(desc(favourites.createdAt));
    return rows.map((r) => toListingCard(r.listing));
  }

  async ids(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({ listingId: favourites.listingId })
      .from(favourites)
      .where(eq(favourites.userId, userId));
    return rows.map((r) => r.listingId);
  }

  async add(userId: string, listingId: string): Promise<void> {
    const [listing] = await this.db
      .select({ id: listings.id })
      .from(listings)
      .where(eq(listings.id, listingId));
    if (!listing) throw new NotFoundException('Listing not found');
    await this.db.insert(favourites).values({ userId, listingId }).onConflictDoNothing();
  }

  async remove(userId: string, listingId: string): Promise<void> {
    await this.db
      .delete(favourites)
      .where(and(eq(favourites.userId, userId), eq(favourites.listingId, listingId)));
  }
}
