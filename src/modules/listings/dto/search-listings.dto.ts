import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AREA_SLUGS, type AreaSlug } from '../../../common/constants/areas';
import {
  PROPERTY_TYPES,
  type PropertyType,
  SORT_OPTIONS,
  type SortOption,
} from '../../../common/constants/domain';
import { BooleanQuery } from '../../../common/dto/boolean-query';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import type { ListingFilters } from '../../../common/types/listing-filters';

export class SearchListingsDto extends PaginationQueryDto implements ListingFilters {
  @IsOptional()
  @IsIn(AREA_SLUGS)
  area?: AreaSlug;

  @IsOptional()
  @IsIn(PROPERTY_TYPES)
  type?: PropertyType;

  /** Exact bedroom count; 0 = studio. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  bedrooms?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  minBedrooms?: number;

  /** Minimum annual rent in AED. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  /** Maximum annual rent in AED. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @IsOptional()
  @BooleanQuery()
  @IsBoolean()
  furnished?: boolean;

  @IsOptional()
  @BooleanQuery()
  @IsBoolean()
  petsAllowed?: boolean;

  /** Only listings within 800 m walking distance of a metro station. */
  @IsOptional()
  @BooleanQuery()
  @IsBoolean()
  nearMetro?: boolean;

  /** Free-text match on title and description. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(SORT_OPTIONS)
  sort?: SortOption;
}

export const pickFilters = ({
  page: _page,
  pageSize: _pageSize,
  ...filters
}: SearchListingsDto): ListingFilters => filters;
