import { defineConfig } from 'drizzle-kit';

// `drizzle-kit generate` only diffs the TypeScript schema against previous
// migrations, so no database connection is needed here.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './drizzle',
});
