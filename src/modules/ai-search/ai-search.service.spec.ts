import Anthropic from '@anthropic-ai/sdk';
import { Test } from '@nestjs/testing';
import { AppConfig } from '../../config/app-config.service';
import type { Env } from '../../config/env';
import { AiSearchService, AUTH_FAILURE_COOLDOWN_MS } from './ai-search.service';
import { ANTHROPIC_CLIENT_FACTORY } from './anthropic-client';
import { ClaudeFilterExtractor } from './claude-filter-extractor';
import type { AiSearchFilters } from './search-filters.schema';

const EMPTY: AiSearchFilters = {
  area: null,
  type: null,
  bedrooms: null,
  minBedrooms: null,
  minPrice: null,
  maxPrice: null,
  furnished: null,
  petsAllowed: null,
  nearMetro: null,
  sort: null,
};

describe('AiSearchService', () => {
  const parse = jest.fn();
  const createClient = jest.fn(() => ({ beta: { messages: { parse } } }) as unknown as Anthropic);
  let env: Partial<Env>;
  let service: AiSearchService;

  beforeEach(async () => {
    parse.mockReset();
    createClient.mockClear();
    env = {
      AI_SEARCH_ENABLED: true,
      AI_SEARCH_MODEL: 'claude-opus-5-5',
      AI_SEARCH_TIMEOUT_MS: 5000,
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AiSearchService,
        ClaudeFilterExtractor,
        { provide: ANTHROPIC_CLIENT_FACTORY, useValue: createClient },
        { provide: AppConfig, useValue: { get: (key: keyof Env) => env[key] } },
      ],
    }).compile();
    service = moduleRef.get(AiSearchService);
  });

  afterEach(() => jest.useRealTimers());

  it('uses Claude structured output when it succeeds', async () => {
    parse.mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: {
        ...EMPTY,
        area: 'dubai-marina',
        bedrooms: 2,
        maxPrice: 80000,
        nearMetro: true,
      },
    });

    const result = await service.interpret('2BHK near metro in Marina under 80k');

    expect(result).toEqual({
      source: 'ai',
      filters: { area: 'dubai-marina', bedrooms: 2, maxPrice: 80000, nearMetro: true },
    });
    const [params, options] = parse.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 1024,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: '2BHK near metro in Marina under 80k' }],
    });
    expect(options).toEqual({ timeout: 5000, maxRetries: 0 });
  });

  it('repairs a swapped price range from the model', async () => {
    parse.mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { ...EMPTY, minPrice: 90000, maxPrice: 60000 },
    });
    const result = await service.interpret('between 60k and 90k');
    expect(result.filters).toEqual({ minPrice: 60000, maxPrice: 90000 });
  });

  it('falls back to the rules parser on a refusal', async () => {
    parse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });
    const result = await service.interpret('studio in JVC under 55k');
    expect(result).toEqual({
      source: 'rules',
      fallbackReason: 'refusal',
      filters: { area: 'jumeirah-village-circle', bedrooms: 0, maxPrice: 55000 },
    });
  });

  it('falls back when the output cannot be parsed', async () => {
    parse.mockResolvedValue({ stop_reason: 'max_tokens', parsed_output: null });
    expect(await service.interpret('villa')).toMatchObject({
      source: 'rules',
      fallbackReason: 'invalid_output',
    });
  });

  it('falls back on a timeout without opening the circuit', async () => {
    parse.mockRejectedValue(new Anthropic.APIConnectionTimeoutError());
    expect(await service.interpret('villa')).toMatchObject({
      source: 'rules',
      fallbackReason: 'timeout',
    });
    expect(service.status.circuitOpen).toBe(false);
  });

  it.each([
    [
      'missing credentials',
      () => new Anthropic.CredentialsError('Could not resolve authentication method'),
    ],
    [
      'a rejected key',
      () => new Anthropic.AuthenticationError(401, {}, 'invalid x-api-key', new Headers()),
    ],
  ])('skips Claude for 10 minutes after %s', async (_label, makeError) => {
    jest.useFakeTimers({ now: new Date('2026-12-17T10:00:00Z') });
    parse.mockRejectedValue(makeError());

    expect(await service.interpret('2br marina')).toMatchObject({
      source: 'rules',
      fallbackReason: 'auth',
    });
    expect(await service.interpret('2br marina')).toMatchObject({
      source: 'rules',
      fallbackReason: 'circuit_open',
    });
    expect(parse).toHaveBeenCalledTimes(1);

    jest.setSystemTime(Date.now() + AUTH_FAILURE_COOLDOWN_MS + 1);
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: { ...EMPTY, bedrooms: 2 } });
    expect(await service.interpret('2br marina')).toEqual({
      source: 'ai',
      filters: { bedrooms: 2 },
    });
  });

  it('never builds a client when AI search is disabled', async () => {
    env.AI_SEARCH_ENABLED = false;
    expect(await service.interpret('2br marina')).toMatchObject({
      source: 'rules',
      fallbackReason: 'disabled',
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('builds the client lazily, once', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: EMPTY });
    expect(createClient).not.toHaveBeenCalled();
    await service.interpret('a');
    await service.interpret('b');
    expect(createClient).toHaveBeenCalledTimes(1);
  });
});
