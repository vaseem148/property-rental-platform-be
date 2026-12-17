import { PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AREA_SLUGS, type AreaSlug } from '../../../common/constants/areas';
import {
  AMENITIES,
  type Amenity,
  CHEQUE_OPTIONS,
  type ChequeOption,
  PROPERTY_TYPES,
  type PropertyType,
} from '../../../common/constants/domain';

/** Images are either our own uploads or curated Unsplash photos. */
const IMAGE_URL = /^(\/uploads\/[\w.-]+|https:\/\/images\.unsplash\.com\/\S+)$/;

export class CreateListingDto {
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  titleEn: string;

  @IsString()
  @MinLength(4)
  @MaxLength(160)
  titleAr: string;

  @IsString()
  @MinLength(40)
  @MaxLength(5000)
  descriptionEn: string;

  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  descriptionAr: string;

  @IsIn(PROPERTY_TYPES)
  type: PropertyType;

  @IsInt()
  @Min(0)
  @Max(10)
  bedrooms: number;

  @IsInt()
  @Min(1)
  @Max(12)
  bathrooms: number;

  @IsInt()
  @Min(150)
  @Max(50000)
  sizeSqft: number;

  /** Annual rent in AED. */
  @IsInt()
  @Min(10000)
  @Max(20000000)
  annualRent: number;

  @IsIn(CHEQUE_OPTIONS)
  cheques: ChequeOption;

  @IsBoolean()
  furnished: boolean;

  @IsBoolean()
  petsAllowed: boolean;

  @IsArray()
  @ArrayMaxSize(AMENITIES.length)
  @IsIn(AMENITIES, { each: true })
  amenities: Amenity[];

  @IsIn(AREA_SLUGS)
  area: AreaSlug;

  @IsLatitude()
  lat: number;

  @IsLongitude()
  lng: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  metroStation?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20000)
  metroDistanceM?: number | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @Matches(IMAGE_URL, {
    each: true,
    message: 'each image must be an uploaded file or an Unsplash URL',
  })
  images: string[];
}

export class UpdateListingDto extends PartialType(CreateListingDto) {}

export class UpdateListingStatusDto {
  /** Agents can toggle a published listing between active and rented. */
  @IsIn(['active', 'rented'])
  status: 'active' | 'rented';
}
