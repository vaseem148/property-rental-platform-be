import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service';
import { DATABASE, DATABASE_CONNECTION, type DatabaseConnection } from './database.types';
import { openDatabase } from './open-database';
import { isDatabaseEmpty, seedDatabase } from './seed/seed';

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_CONNECTION,
      inject: [AppConfig],
      useFactory: async (config: AppConfig): Promise<DatabaseConnection> => {
        const logger = new Logger('Database');
        const connection = await openDatabase({
          databaseUrl: config.get('DATABASE_URL'),
          pgliteDataDir: config.get('PGLITE_DATA_DIR'),
        });
        logger.log(`Connected using ${connection.driver}; migrations applied`);

        if (config.get('AUTO_SEED') && (await isDatabaseEmpty(connection.db))) {
          const summary = await seedDatabase(connection.db);
          logger.log(`Empty database seeded: ${JSON.stringify(summary)}`);
        }
        return connection;
      },
    },
    {
      provide: DATABASE,
      inject: [DATABASE_CONNECTION],
      useFactory: (connection: DatabaseConnection) => connection.db,
    },
  ],
  exports: [DATABASE, DATABASE_CONNECTION],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection) {}

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }
}
