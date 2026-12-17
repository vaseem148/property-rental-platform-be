import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessTokenGuard } from './common/guards/access-token.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { HttpThrottlerGuard } from './common/throttling/http-throttler.guard';
import { AppConfig } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { AdminModule } from './modules/admin/admin.module';
import { AiSearchModule } from './modules/ai-search/ai-search.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChatModule } from './modules/chat/chat.module';
import { FavouritesModule } from './modules/favourites/favourites.module';
import { HealthModule } from './modules/health/health.module';
import { ListingsModule } from './modules/listings/listings.module';
import { SavedSearchesModule } from './modules/saved-searches/saved-searches.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { ViewingsModule } from './modules/viewings/viewings.module';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
        skipIf: () => config.get('NODE_ENV') === 'test',
      }),
    }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    ListingsModule,
    AiSearchModule,
    ViewingsModule,
    ChatModule,
    FavouritesModule,
    SavedSearchesModule,
    UploadsModule,
    AnalyticsModule,
    AdminModule,
  ],
  providers: [
    // Order matters: rate limit, then authenticate, then authorise.
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
