import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types/auth-user';
import type { ListingCard } from '../listings/listing.mapper';
import { FavouritesService } from './favourites.service';

@ApiTags('favourites')
@ApiBearerAuth()
@Roles('tenant')
@Controller('favourites')
export class FavouritesController {
  constructor(private readonly favourites: FavouritesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<ListingCard[]> {
    return this.favourites.list(user.id);
  }

  /** Just the listing ids, for heart icons on result cards. */
  @Get('ids')
  ids(@CurrentUser() user: AuthUser): Promise<string[]> {
    return this.favourites.ids(user.id);
  }

  @Put(':listingId')
  @HttpCode(204)
  add(
    @CurrentUser() user: AuthUser,
    @Param('listingId', ParseUUIDPipe) listingId: string,
  ): Promise<void> {
    return this.favourites.add(user.id, listingId);
  }

  @Delete(':listingId')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('listingId', ParseUUIDPipe) listingId: string,
  ): Promise<void> {
    return this.favourites.remove(user.id, listingId);
  }
}
