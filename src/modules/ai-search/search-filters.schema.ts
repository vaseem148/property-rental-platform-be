import { z } from 'zod';
import { AREA_SLUGS } from '../../common/constants/areas';
import { PROPERTY_TYPES, SORT_OPTIONS } from '../../common/constants/domain';
import type { ListingFilters } from '../../common/types/listing-filters';

/**
 * Structured-output contract for Claude. Every field is required but nullable,
 * so the model states "not mentioned" explicitly instead of guessing.
 */
export const aiSearchFiltersSchema = z.object({
  area: z.enum(AREA_SLUGS).nullable().describe('Community slug, or null if no area is mentioned'),
  type: z.enum(PROPERTY_TYPES).nullable().describe('Property type, or null'),
  bedrooms: z.number().int().nullable().describe('Exact bedroom count; 0 for a studio'),
  minBedrooms: z.number().int().nullable().describe('Lower bound such as "3+ bedrooms"'),
  minPrice: z.number().int().nullable().describe('Minimum ANNUAL rent in AED'),
  maxPrice: z.number().int().nullable().describe('Maximum ANNUAL rent in AED'),
  furnished: z
    .boolean()
    .nullable()
    .describe('true = furnished, false = unfurnished, null = not mentioned'),
  petsAllowed: z.boolean().nullable().describe('true only if the user needs pets allowed'),
  nearMetro: z.boolean().nullable().describe('true if the user wants to be near a metro station'),
  sort: z.enum(SORT_OPTIONS).nullable().describe('Requested ordering, or null'),
});

export type AiSearchFilters = z.infer<typeof aiSearchFiltersSchema>;

/** Drops nulls and repairs values the model could still get wrong (negative, swapped range). */
export function toListingFilters(ai: AiSearchFilters): ListingFilters {
  const filters: ListingFilters = {};
  if (ai.area) filters.area = ai.area;
  if (ai.type) filters.type = ai.type;
  if (ai.bedrooms !== null && ai.bedrooms >= 0 && ai.bedrooms <= 10) filters.bedrooms = ai.bedrooms;
  if (
    ai.minBedrooms !== null &&
    ai.minBedrooms > 0 &&
    ai.minBedrooms <= 10 &&
    filters.bedrooms === undefined
  ) {
    filters.minBedrooms = ai.minBedrooms;
  }
  let [min, max] = [positive(ai.minPrice), positive(ai.maxPrice)];
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (min !== undefined) filters.minPrice = min;
  if (max !== undefined) filters.maxPrice = max;
  if (ai.furnished !== null) filters.furnished = ai.furnished;
  if (ai.petsAllowed) filters.petsAllowed = true;
  if (ai.nearMetro) filters.nearMetro = true;
  if (ai.sort) filters.sort = ai.sort;
  return filters;
}

const positive = (value: number | null) => (value !== null && value > 0 ? value : undefined);
