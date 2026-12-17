import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import { migrate as migrateNodePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import type { Database, DatabaseConnection } from './database.types';
import * as schema from './schema';

/** Resolves to <project>/drizzle from both src/ (ts-node, jest) and dist/ (compiled). */
export const MIGRATIONS_FOLDER = resolve(__dirname, '..', '..', 'drizzle');

export interface OpenDatabaseOptions {
  databaseUrl?: string;
  /** Directory for the embedded database, or "memory://" for an in-memory one. */
  pgliteDataDir: string;
}

/**
 * Real PostgreSQL when DATABASE_URL is set; otherwise embedded PGlite (Postgres
 * compiled to WASM) so the project runs with zero setup. Migrations run on open.
 */
export async function openDatabase(options: OpenDatabaseOptions): Promise<DatabaseConnection> {
  if (options.databaseUrl) {
    const pool = new Pool({ connectionString: options.databaseUrl, max: 10 });
    const db = drizzleNodePg(pool, { schema });
    await migrateNodePg(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, driver: 'postgres', close: () => pool.end() };
  }

  const client = new PGlite(options.pgliteDataDir);
  const pglite = drizzlePglite(client, { schema });
  await migratePglite(pglite, { migrationsFolder: MIGRATIONS_FOLDER });
  return {
    // Same query-builder surface; only the raw result type differs (see Database).
    db: pglite as unknown as Database,
    driver: 'pglite',
    close: () => client.close(),
  };
}
