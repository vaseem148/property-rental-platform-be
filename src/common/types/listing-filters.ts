import type { AreaSlug } from '../constants/areas';
import type { PropertyType, SortOption } from '../constants/domain';

/** The single filter shape shared by the search form, saved searches and the AI parser. */
export interface ListingFilters {
  area?: AreaSlug;
  type?: PropertyType;
  /** Exact bedroom count; 0 means studio. */
  bedrooms?: number;
  minBedrooms?: number;
  minPrice?: number;
  maxPrice?: number;
  furnished?: boolean;
  petsAllowed?: boolean;
  nearMetro?: boolean;
  q?: string;
  sort?: SortOption;
}
