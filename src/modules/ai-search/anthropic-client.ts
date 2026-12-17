import Anthropic from '@anthropic-ai/sdk';

export const ANTHROPIC_CLIENT_FACTORY = Symbol('ANTHROPIC_CLIENT_FACTORY');

export type AnthropicClientFactory = () => Anthropic;

/**
 * Zero-argument client: the SDK resolves ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an
 * `ant auth login` profile itself. Missing credentials surface as a CredentialsError on
 * the first request, which the search service turns into a rules-parser fallback.
 */
export const createAnthropicClient: AnthropicClientFactory = () => new Anthropic();
