import { sql } from 'drizzle-orm';
import { MIGRATIONS_FOLDER } from '../open-database';
import { seedDatabase } from '../seed/seed';
import { runWithDatabase } from './run-cli';

// Drops everything (including Drizzle's migration journal), closes, then reopens so
// migrations re-run from scratch before seeding. Stop the API first when using PGlite:
// the embedded database is single-process.
runWithDatabase(async ({ db, driver }) => {
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema public cascade`);
  await db.execute(sql`create schema public`);
  console.log(`Dropped all tables in the ${driver} database.`);
})
  .then(() =>
    runWithDatabase(async ({ db, driver }) => {
      const summary = await seedDatabase(db);
      console.log(`Re-applied migrations from ${MIGRATIONS_FOLDER} and seeded ${driver}:`, summary);
    }),
  )
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
