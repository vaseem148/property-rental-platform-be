import { z } from 'zod';

/** Socket.io event names shared by the gateway and the web client. */
export const ChatEvents = {
  join: 'conversation:join',
  leave: 'conversation:leave',
  send: 'message:send',
  typing: 'typing',
  read: 'conversation:read',
  newMessage: 'message:new',
} as const;

export const conversationPayload = z.object({ conversationId: z.uuid() });
export const sendPayload = conversationPayload.extend({ body: z.string().trim().min(1).max(2000) });
export const typingPayload = conversationPayload.extend({ isTyping: z.boolean() });

export const userRoom = (userId: string) => `user:${userId}`;
export const conversationRoom = (conversationId: string) => `conversation:${conversationId}`;

/** Every client->server event is acknowledged with this shape. */
export type Ack<T = void> = { ok: true; data?: T } | { ok: false; error: string };
