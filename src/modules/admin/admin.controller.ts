import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Paginated } from '../../common/dto/pagination.dto';
import type { AuthUser } from '../../common/types/auth-user';
import type { PublicUser } from '../users/user.mapper';
import {
  type AdminListing,
  AdminService,
  type AdminUser,
  type PlatformStats,
} from './admin.service';
import {
  AdminListingsQueryDto,
  AdminUsersQueryDto,
  RejectListingDto,
  UpdateUserDto,
} from './dto/admin.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('stats')
  stats(): Promise<PlatformStats> {
    return this.admin.stats();
  }

  @Get('listings')
  listings(@Query() query: AdminListingsQueryDto): Promise<Paginated<AdminListing>> {
    return this.admin.listings(query);
  }

  @HttpCode(204)
  @Post('listings/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.admin.approve(id);
  }

  @HttpCode(204)
  @Post('listings/:id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectListingDto): Promise<void> {
    return this.admin.reject(id, dto.reason);
  }

  @Get('users')
  users(@Query() query: AdminUsersQueryDto): Promise<Paginated<AdminUser>> {
    return this.admin.users(query);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<PublicUser> {
    return this.admin.updateUser(admin.id, id, dto);
  }
}
