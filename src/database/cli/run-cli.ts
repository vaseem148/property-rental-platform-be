import { existsSync } from 'node:fs';
import { validateEnv } from '../../config/env';
import type { DatabaseConnection } from '../database.types';
import { openDatabase } from '../open-database';

/** Opens the configured database (same rules as the API), runs a task, then closes it. */
export async function runWithDatabase(task: (connection: DatabaseConnection) => Promise<void>) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = validateEnv(process.env);
  const connection = await openDatabase({
    databaseUrl: env.DATABASE_URL,
    pgliteDataDir: env.PGLITE_DATA_DIR,
  });
  try {
    await task(connection);
  } finally {
    await connection.close();
  }
}
