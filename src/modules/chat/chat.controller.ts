import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types/auth-user';
import { ChatGateway } from './chat.gateway';
import { type ChatMessage, ChatService, type ConversationSummary } from './chat.service';
import { MessagesQueryDto, SendMessageDto, StartConversationDto } from './dto/chat.dto';

@ApiTags('chat')
@ApiBearerAuth()
@Roles('tenant', 'agent')
@Controller('conversations')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<ConversationSummary[]> {
    return this.chat.list(user);
  }

  @Get('unread-count')
  async unread(@CurrentUser() user: AuthUser): Promise<{ count: number }> {
    return { count: await this.chat.unreadTotal(user) };
  }

  /** Opens (or reuses) the tenant's conversation about a listing, optionally with a first message. */
  @Roles('tenant')
  @Post()
  async start(
    @CurrentUser() user: AuthUser,
    @Body() dto: StartConversationDto,
  ): Promise<ConversationSummary> {
    const conversation = await this.chat.start(user, dto.listingId);
    if (!dto.message) return conversation;
    const { message, recipientId } = await this.chat.send(user, conversation.id, dto.message);
    this.gateway.broadcast(message, recipientId);
    return this.chat.summary(user, conversation.id);
  }

  @Get(':id')
  one(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ConversationSummary> {
    return this.chat.summary(user, id);
  }

  @Get(':id/messages')
  messages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MessagesQueryDto,
  ): Promise<ChatMessage[]> {
    return this.chat.messages(user, id, query.before, query.limit);
  }

  @Post(':id/messages')
  async send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ): Promise<ChatMessage> {
    const { message, recipientId } = await this.chat.send(user, id, dto.body);
    this.gateway.broadcast(message, recipientId);
    return message;
  }

  @HttpCode(200)
  @Post(':id/read')
  async read(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ updated: number }> {
    return { updated: await this.chat.markRead(user, id) };
  }
}
