import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types/auth-user';
import { type AgentAnalytics, AnalyticsService } from './analytics.service';

export class AnalyticsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([7, 30, 90])
  days: number = 30;

  /** Limit the time series to one listing. */
  @IsOptional()
  @IsUUID()
  listingId?: string;
}

@ApiTags('agent')
@ApiBearerAuth()
@Roles('agent')
@Controller('agent/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  overview(
    @CurrentUser() agent: AuthUser,
    @Query() query: AnalyticsQueryDto,
  ): Promise<AgentAnalytics> {
    return this.analytics.forAgent(agent.id, query.days, query.listingId);
  }
}
