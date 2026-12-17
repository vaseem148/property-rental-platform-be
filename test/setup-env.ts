// Runs before every test file. Tests never touch a real database or the Anthropic API.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PGLITE_DATA_DIR = 'memory://';
process.env.AUTO_SEED = 'true';
process.env.AI_SEARCH_ENABLED = 'false';
process.env.SWAGGER_ENABLED = 'false';
// e2e tests replay rotated tokens immediately and expect theft detection.
process.env.REFRESH_REUSE_GRACE_SECONDS = '0';
process.env.UPLOADS_DIR = mkdtempSync(join(tmpdir(), 'sakan-uploads-'));
delete process.env.DATABASE_URL;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
