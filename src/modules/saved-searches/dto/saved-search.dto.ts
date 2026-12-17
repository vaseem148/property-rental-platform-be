import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { SearchListingsDto } from '../../listings/dto/search-listings.dto';

export class SavedSearchFiltersDto extends OmitType(SearchListingsDto, [
  'page',
  'pageSize',
] as const) {}

export class CreateSavedSearchDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ValidateNested()
  @Type(() => SavedSearchFiltersDto)
  filters: SavedSearchFiltersDto;
}
