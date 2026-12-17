import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { Paginated } from '../../common/dto/pagination.dto';
import type { AuthUser } from '../../common/types/auth-user';
import { pickFilters, SearchListingsDto } from './dto/search-listings.dto';
import type { ListingCard, ListingDetail } from './listing.mapper';
import { type AreaStats, ListingsService } from './listings.service';

@ApiTags('listings')
@Public()
@Controller('listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  /** Filtered, sorted and paginated search over active listings. */
  @Get()
  search(@Query() query: SearchListingsDto): Promise<Paginated<ListingCard>> {
    return this.listings.search(pickFilters(query), query.page, query.pageSize);
  }

  @Get('featured')
  featured(): Promise<ListingCard[]> {
    return this.listings.featured();
  }

  /** Active listing count and rent range per community. */
  @Get('areas')
  areas(): Promise<AreaStats[]> {
    return this.listings.areaStats();
  }

  @Get(':id')
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() viewer?: AuthUser,
  ): Promise<ListingDetail> {
    return this.listings.getDetail(id, viewer);
  }

  @Get(':id/similar')
  similar(@Param('id', ParseUUIDPipe) id: string): Promise<ListingCard[]> {
    return this.listings.similar(id);
  }
}
