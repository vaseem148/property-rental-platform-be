import { Module } from '@nestjs/common';
import { AgentListingsController } from './agent-listings.controller';
import { ListingsController } from './listings.controller';
import { ListingsService } from './listings.service';

@Module({
  controllers: [ListingsController, AgentListingsController],
  providers: [ListingsService],
  exports: [ListingsService],
})
export class ListingsModule {}
