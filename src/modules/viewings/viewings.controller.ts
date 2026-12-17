import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types/auth-user';
import { CreateViewingDto, ViewingActionDto } from './dto/viewing.dto';
import { type ViewingView, ViewingsService } from './viewings.service';

@ApiTags('viewings')
@ApiBearerAuth()
@Controller('viewings')
export class ViewingsController {
  constructor(private readonly viewings: ViewingsService) {}

  @Roles('tenant')
  @Post()
  request(@CurrentUser() user: AuthUser, @Body() dto: CreateViewingDto): Promise<ViewingView> {
    return this.viewings.request(user, dto);
  }

  /** Tenants see their requests; agents see requests for their listings. */
  @Roles('tenant', 'agent')
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<ViewingView[]> {
    return this.viewings.list(user);
  }

  @Roles('tenant', 'agent')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ViewingView> {
    return this.viewings.get(user, id);
  }

  /** approve | decline | propose (agent), accept (tenant), cancel (either). */
  @Roles('tenant', 'agent')
  @HttpCode(200)
  @Post(':id/actions')
  act(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ViewingActionDto,
  ): Promise<ViewingView> {
    return this.viewings.act(user, id, dto);
  }
}
