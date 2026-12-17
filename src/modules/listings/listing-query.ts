import { asc, desc, eq, gte, ilike, lte, or, type SQL } from 'drizzle-orm';
import { NEAR_METRO_MAX_METRES, type SortOption } from '../../common/constants/domain';
import type { ListingFilters } from '../../common/types/listing-filters';
import { listings } from '../../database/schema';

/** Translates the shared filter shape into SQL predicates over active listings. */
export function listingConditions(filters: ListingFilters): SQL[] {
  const conditions: SQL[] = [eq(listings.status, 'active')];
  const {
    area,
    type,
    bedrooms,
    minBedrooms,
    minPrice,
    maxPrice,
    furnished,
    petsAllowed,
    nearMetro,
    q,
  } = filters;

  if (area) conditions.push(eq(listings.area, area));
  if (type) conditions.push(eq(listings.type, type));
  if (bedrooms !== undefined) conditions.push(eq(listings.bedrooms, bedrooms));
  if (minBedrooms !== undefined) conditions.push(gte(listings.bedrooms, minBedrooms));
  if (minPrice !== undefined) conditions.push(gte(listings.annualRent, minPrice));
  if (maxPrice !== undefined) conditions.push(lte(listings.annualRent, maxPrice));
  if (furnished !== undefined) conditions.push(eq(listings.furnished, furnished));
  if (petsAllowed) conditions.push(eq(listings.petsAllowed, true));
  // Listings with no metro station have a NULL distance and are excluded by the comparison.
  if (nearMetro) conditions.push(lte(listings.metroDistanceM, NEAR_METRO_MAX_METRES));
  if (q?.trim()) {
    const pattern = `%${q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const text = or(
      ilike(listings.titleEn, pattern),
      ilike(listings.titleAr, pattern),
      ilike(listings.descriptionEn, pattern),
    );
    if (text) conditions.push(text);
  }
  return conditions;
}

export function listingOrder(sort: SortOption = 'newest'): SQL[] {
  switch (sort) {
    case 'price_asc':
      return [asc(listings.annualRent), desc(listings.publishedAt)];
    case 'price_desc':
      return [desc(listings.annualRent), desc(listings.publishedAt)];
    case 'size_desc':
      return [desc(listings.sizeSqft), desc(listings.publishedAt)];
    case 'popular':
      return [desc(listings.viewCount), desc(listings.publishedAt)];
    case 'newest':
      return [desc(listings.publishedAt), desc(listings.createdAt)];
  }
}
