import { isDatabaseEmpty, seedDatabase } from '../seed/seed';
import { runWithDatabase } from './run-cli';

runWithDatabase(async ({ db, driver }) => {
  if (!(await isDatabaseEmpty(db))) {
    console.log(`The ${driver} database already has data. Run "pnpm db:reset" to wipe and reseed.`);
    return;
  }
  const summary = await seedDatabase(db);
  console.log(`Seeded ${driver} database:`, summary);
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
