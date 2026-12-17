import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types/auth-user';
import {
  CreateListingDto,
  UpdateListingDto,
  UpdateListingStatusDto,
} from './dto/listing-input.dto';
import type { ListingDetail } from './listing.mapper';
import { type AgentListing, ListingsService } from './listings.service';

@ApiTags('agent')
@ApiBearerAuth()
@Roles('agent')
@Controller('agent/listings')
export class AgentListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  mine(@CurrentUser() agent: AuthUser): Promise<AgentListing[]> {
    return this.listings.listForAgent(agent.id);
  }

  @Get(':id')
  one(
    @CurrentUser() agent: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ListingDetail> {
    return this.listings.getForAgent(agent, id);
  }

  @Post()
  create(@CurrentUser() agent: AuthUser, @Body() dto: CreateListingDto): Promise<ListingDetail> {
    return this.listings.create(agent.id, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() agent: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateListingDto,
  ): Promise<ListingDetail> {
    return this.listings.update(agent, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() agent: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateListingStatusDto,
  ): Promise<ListingDetail> {
    return this.listings.setStatus(agent, id, dto.status);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() agent: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.listings.remove(agent, id);
  }
}
