import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

/**
 * Both drivers expose the same Drizzle query builder, so the app is typed
 * against the node-postgres flavour and stays driver-agnostic.
 */
export type Database = NodePgDatabase<typeof schema>;

export type DatabaseDriver = 'postgres' | 'pglite';

export interface DatabaseConnection {
  db: Database;
  driver: DatabaseDriver;
  close(): Promise<void>;
}

export const DATABASE = Symbol('DATABASE');
export const DATABASE_CONNECTION = Symbol('DATABASE_CONNECTION');
