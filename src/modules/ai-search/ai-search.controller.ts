import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import type { Paginated } from '../../common/dto/pagination.dto';
import type { ListingCard } from '../listings/listing.mapper';
import { ListingsService } from '../listings/listings.service';
import { AiSearchService, type QueryInterpretation } from './ai-search.service';
import { AiSearchDto } from './dto/ai-search.dto';

export interface AiSearchResponse extends QueryInterpretation {
  query: string;
  results: Paginated<ListingCard>;
}

@ApiTags('search')
@Controller('search')
export class AiSearchController {
  constructor(
    private readonly aiSearch: AiSearchService,
    private readonly listings: ListingsService,
  ) {}

  /** Natural-language search: Claude (or the rules fallback) extracts filters, then the normal search runs. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('ai')
  async search(@Body() dto: AiSearchDto): Promise<AiSearchResponse> {
    const interpretation = await this.aiSearch.interpret(dto.query);
    const results = await this.listings.search(interpretation.filters, dto.page, dto.pageSize);
    return { query: dto.query, ...interpretation, results };
  }
}
