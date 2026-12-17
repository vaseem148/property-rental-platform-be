import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { ListingFilters } from '../../common/types/listing-filters';
import { DATABASE, type Database } from '../../database/database.types';
import { savedSearches } from '../../database/schema';
import type { CreateSavedSearchDto } from './dto/saved-search.dto';

export interface SavedSearchView {
  id: string;
  name: string;
  filters: ListingFilters;
  createdAt: string;
}

const MAX_SAVED_SEARCHES = 20;

@Injectable()
export class SavedSearchesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(userId: string): Promise<SavedSearchView[]> {
    const rows = await this.db
      .select()
      .from(savedSearches)
      .where(eq(savedSearches.userId, userId))
      .orderBy(desc(savedSearches.createdAt));
    return rows.map(toView);
  }

  async create(userId: string, dto: CreateSavedSearchDto): Promise<SavedSearchView> {
    const existing = await this.list(userId);
    if (existing.length >= MAX_SAVED_SEARCHES) {
      throw new BadRequestException(`You can keep up to ${MAX_SAVED_SEARCHES} saved searches`);
    }
    // Round-trip through JSON so only the filters that were actually set are stored.
    const filters = JSON.parse(JSON.stringify(dto.filters)) as ListingFilters;
    const [row] = await this.db
      .insert(savedSearches)
      .values({ userId, name: dto.name, filters })
      .returning();
    if (!row) throw new Error('Saved search insert returned no row');
    return toView(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(savedSearches)
      .where(and(eq(savedSearches.id, id), eq(savedSearches.userId, userId)))
      .returning({ id: savedSearches.id });
    if (deleted.length === 0) throw new NotFoundException('Saved search not found');
  }
}

const toView = (row: typeof savedSearches.$inferSelect): SavedSearchView => ({
  id: row.id,
  name: row.name,
  filters: row.filters,
  createdAt: row.createdAt.toISOString(),
});
