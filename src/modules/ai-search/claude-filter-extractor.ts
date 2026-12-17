import { Inject, Injectable } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AppConfig } from '../../config/app-config.service';
import { ANTHROPIC_CLIENT_FACTORY, type AnthropicClientFactory } from './anthropic-client';
import { SEARCH_SYSTEM_PROMPT } from './prompt';
import { type AiSearchFilters, aiSearchFiltersSchema } from './search-filters.schema';

export class AiExtractionError extends Error {
  constructor(readonly reason: 'refusal' | 'invalid_output') {
    super(`Claude could not extract filters: ${reason}`);
  }
}

/** Asks Claude to turn a free-text query into filters via structured outputs. */
@Injectable()
export class ClaudeFilterExtractor {
  private client?: Anthropic;

  constructor(
    @Inject(ANTHROPIC_CLIENT_FACTORY) private readonly createClient: AnthropicClientFactory,
    private readonly config: AppConfig,
  ) {}

  async extract(query: string): Promise<AiSearchFilters> {
    // Built lazily so the API boots, and the rules parser works, with no credentials at all.
    this.client ??= this.createClient();

    const response = await this.client.beta.messages.parse(
      {
        model: this.config.get('AI_SEARCH_MODEL'),
        max_tokens: 1024,
        // Server-side fallback: if the model declines on policy grounds, the API retries
        // the same request on the default fallback model inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(aiSearchFiltersSchema) },
        system: SEARCH_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: query }],
      },
      { timeout: this.config.get('AI_SEARCH_TIMEOUT_MS'), maxRetries: 0 },
    );

    if (response.stop_reason === 'refusal') throw new AiExtractionError('refusal');
    if (!response.parsed_output) throw new AiExtractionError('invalid_output');
    return response.parsed_output;
  }
}
