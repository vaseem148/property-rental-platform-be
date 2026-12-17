import { HttpException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { DefaultEventsMap, Namespace, Socket } from 'socket.io';
import type { z } from 'zod';
import type { AccessTokenPayload, AuthUser } from '../../common/types/auth-user';
import {
  type Ack,
  ChatEvents,
  conversationPayload,
  conversationRoom,
  sendPayload,
  typingPayload,
  userRoom,
} from './chat.events';
import { type ChatMessage, ChatService } from './chat.service';

interface SocketData {
  user: AuthUser;
}
type AuthedSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

/**
 * Real-time chat on the /chat namespace. Sockets authenticate in the handshake
 * with the same short-lived JWT the REST API uses (sent as `auth.token`), so no
 * cookies cross origins. CORS for the namespace comes from SocketIoAdapter.
 */
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  private readonly server: Namespace<
    DefaultEventsMap,
    DefaultEventsMap,
    DefaultEventsMap,
    SocketData
  >;

  constructor(
    private readonly jwt: JwtService,
    private readonly chat: ChatService,
  ) {}

  afterInit(
    namespace: Namespace<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>,
  ): void {
    namespace.use((socket, next) => {
      const token: unknown = (socket.handshake.auth as Record<string, unknown> | undefined)?.token;
      if (typeof token !== 'string') return next(new Error('unauthorized'));
      this.jwt
        .verifyAsync<AccessTokenPayload>(token)
        .then((payload) => {
          socket.data.user = {
            id: payload.sub,
            email: payload.email,
            name: payload.name,
            role: payload.role,
          };
          next();
        })
        .catch(() => next(new Error('unauthorized')));
    });
  }

  async handleConnection(socket: AuthedSocket): Promise<void> {
    await socket.join(userRoom(socket.data.user.id));
  }

  @SubscribeMessage(ChatEvents.join)
  join(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(conversationPayload, body, async ({ conversationId }) => {
      await this.chat.assertParticipant(socket.data.user, conversationId);
      await socket.join(conversationRoom(conversationId));
    });
  }

  @SubscribeMessage(ChatEvents.leave)
  leave(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(conversationPayload, body, async ({ conversationId }) => {
      await socket.leave(conversationRoom(conversationId));
    });
  }

  @SubscribeMessage(ChatEvents.send)
  send(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<ChatMessage>> {
    return this.handle(sendPayload, body, async ({ conversationId, body: text }) => {
      const { message, recipientId } = await this.chat.send(socket.data.user, conversationId, text);
      this.broadcast(message, recipientId);
      return message;
    });
  }

  @SubscribeMessage(ChatEvents.typing)
  typing(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(typingPayload, body, ({ conversationId, isTyping }) => {
      const room = conversationRoom(conversationId);
      // Only sockets that passed the participant check in `join` are in the room.
      if (!socket.rooms.has(room)) throw new Error('Join the conversation first');
      socket.to(room).emit(ChatEvents.typing, {
        conversationId,
        userId: socket.data.user.id,
        name: socket.data.user.name,
        isTyping,
      });
      return Promise.resolve(undefined);
    });
  }

  @SubscribeMessage(ChatEvents.read)
  read(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(conversationPayload, body, async ({ conversationId }) => {
      await this.chat.markRead(socket.data.user, conversationId);
      this.server.to(conversationRoom(conversationId)).emit(ChatEvents.read, {
        conversationId,
        userId: socket.data.user.id,
        readAt: new Date().toISOString(),
      });
    });
  }

  /** Also used by the REST controller so messages sent over HTTP arrive live. */
  broadcast(message: ChatMessage, recipientId: string): void {
    this.server
      .to([
        conversationRoom(message.conversationId),
        userRoom(recipientId),
        userRoom(message.senderId),
      ])
      .emit(ChatEvents.newMessage, message);
  }

  private async handle<S extends z.ZodType, T>(
    schema: S,
    body: unknown,
    run: (payload: z.infer<S>) => Promise<T>,
  ): Promise<Ack<T>> {
    const parsed = schema.safeParse(body);
    if (!parsed.success) return { ok: false, error: 'Invalid payload' };
    try {
      const data = await run(parsed.data);
      return data === undefined ? { ok: true } : { ok: true, data };
    } catch (error) {
      if (!(error instanceof HttpException)) this.logger.error(error);
      return { ok: false, error: error instanceof Error ? error.message : 'Unexpected error' };
    }
  }
}
