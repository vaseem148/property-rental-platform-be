import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module';
import { ANTHROPIC_CLIENT_FACTORY, createAnthropicClient } from './anthropic-client';
import { AiSearchController } from './ai-search.controller';
import { AiSearchService } from './ai-search.service';
import { ClaudeFilterExtractor } from './claude-filter-extractor';

@Module({
  imports: [ListingsModule],
  controllers: [AiSearchController],
  providers: [
    { provide: ANTHROPIC_CLIENT_FACTORY, useValue: createAnthropicClient },
    ClaudeFilterExtractor,
    AiSearchService,
  ],
  exports: [AiSearchService],
})
export class AiSearchModule {}
