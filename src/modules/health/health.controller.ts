import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { Public } from '../../common/decorators/public.decorator';
import { DATABASE_CONNECTION, type DatabaseConnection } from '../../database/database.types';
import { AiSearchService } from '../ai-search/ai-search.service';

export interface HealthStatus {
  status: 'ok';
  database: DatabaseConnection['driver'];
  aiSearch: { enabled: boolean; circuitOpen: boolean };
  uptimeSeconds: number;
}

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    private readonly aiSearch: AiSearchService,
  ) {}

  @Get()
  async check(): Promise<HealthStatus> {
    await this.connection.db.execute(sql`select 1`);
    return {
      status: 'ok',
      database: this.connection.driver,
      aiSearch: this.aiSearch.status,
      uptimeSeconds: Math.round(process.uptime()),
    };
  }
}
