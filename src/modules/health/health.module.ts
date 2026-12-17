import { Module } from '@nestjs/common';
import { AiSearchModule } from '../ai-search/ai-search.module';
import { HealthController } from './health.controller';

@Module({
  imports: [AiSearchModule],
  controllers: [HealthController],
})
export class HealthModule {}
