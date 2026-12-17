import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import type { ListingFilters } from '../../common/types/listing-filters';
import { AppConfig } from '../../config/app-config.service';
import { CircuitBreaker } from './circuit-breaker';
import { AiExtractionError, ClaudeFilterExtractor } from './claude-filter-extractor';
import { parseWithRules } from './rules-parser';
import { toListingFilters } from './search-filters.schema';

export type FallbackReason =
  'disabled' | 'circuit_open' | 'auth' | 'timeout' | 'refusal' | 'invalid_output' | 'error';

export interface QueryInterpretation {
  source: 'ai' | 'rules';
  filters: ListingFilters;
  /** Why the rules parser answered instead of Claude. */
  fallbackReason?: FallbackReason;
}

/** After a credentials problem, stop calling the API for a while instead of failing every search. */
export const AUTH_FAILURE_COOLDOWN_MS = 10 * 60 * 1000;

@Injectable()
export class AiSearchService {
  private readonly logger = new Logger(AiSearchService.name);
  private readonly breaker = new CircuitBreaker();

  constructor(
    private readonly extractor: ClaudeFilterExtractor,
    private readonly config: AppConfig,
  ) {}

  get status(): { enabled: boolean; circuitOpen: boolean } {
    return { enabled: this.config.get('AI_SEARCH_ENABLED'), circuitOpen: this.breaker.isOpen() };
  }

  async interpret(query: string): Promise<QueryInterpretation> {
    const rules = (fallbackReason: FallbackReason): QueryInterpretation => ({
      source: 'rules',
      filters: parseWithRules(query),
      fallbackReason,
    });

    if (!this.config.get('AI_SEARCH_ENABLED')) return rules('disabled');
    if (this.breaker.isOpen()) return rules('circuit_open');

    try {
      const aiFilters = await this.extractor.extract(query);
      return { source: 'ai', filters: toListingFilters(aiFilters) };
    } catch (error) {
      const reason = classify(error);
      if (reason === 'auth') {
        this.breaker.open(AUTH_FAILURE_COOLDOWN_MS);
        this.logger.warn('Claude credentials unavailable; using the rules parser for 10 minutes');
      } else {
        this.logger.warn(`AI search fell back to rules (${reason}): ${describe(error)}`);
      }
      return rules(reason);
    }
  }
}

function classify(error: unknown): FallbackReason {
  if (error instanceof AiExtractionError) return error.reason;
  if (
    error instanceof Anthropic.CredentialsError ||
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return 'auth';
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'timeout';
  return 'error';
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
