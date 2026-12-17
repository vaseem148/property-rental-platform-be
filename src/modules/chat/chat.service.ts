import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/types/auth-user';
import { DATABASE, type Database } from '../../database/database.types';
import {
  type ConversationRow,
  conversations,
  listings,
  type MessageRow,
  messages,
  users,
} from '../../database/schema';

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface ConversationSummary {
  id: string;
  listing: {
    id: string;
    titleEn: string;
    titleAr: string;
    area: string;
    annualRent: number;
    image: string | null;
  };
  counterpart: { id: string; name: string; agencyName: string | null; role: 'tenant' | 'agent' };
  lastMessage: { body: string; senderId: string; createdAt: string } | null;
  unreadCount: number;
  lastMessageAt: string;
}

const tenantUser = alias(users, 'tenant_user');
const agentUser = alias(users, 'agent_user');

@Injectable()
export class ChatService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Finds or creates the single conversation between this tenant and the listing's agent. */
  async start(tenant: AuthUser, listingId: string): Promise<ConversationSummary> {
    const [listing] = await this.db
      .select({ id: listings.id, agentId: listings.agentId, status: listings.status })
      .from(listings)
      .where(eq(listings.id, listingId));
    if (!listing || listing.status === 'draft') throw new NotFoundException('Listing not found');

    await this.db
      .insert(conversations)
      .values({ listingId, tenantId: tenant.id, agentId: listing.agentId })
      .onConflictDoNothing({ target: [conversations.tenantId, conversations.listingId] });
    const [conversation] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.tenantId, tenant.id), eq(conversations.listingId, listingId)));
    if (!conversation) throw new Error('Conversation upsert returned no row');
    return this.summary(tenant, conversation.id);
  }

  async list(user: AuthUser): Promise<ConversationSummary[]> {
    const rows = await this.summaries(user).orderBy(desc(conversations.lastMessageAt));
    return rows.map((row) => toSummary(row, user));
  }

  async summary(user: AuthUser, conversationId: string): Promise<ConversationSummary> {
    const [row] = await this.summaries(user).where(
      and(eq(conversations.id, conversationId), participantOf(user)),
    );
    if (!row) throw new NotFoundException('Conversation not found');
    return toSummary(row, user);
  }

  async messages(
    user: AuthUser,
    conversationId: string,
    before?: string,
    limit = 50,
  ): Promise<ChatMessage[]> {
    await this.assertParticipant(user, conversationId);
    const rows = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          before ? lt(messages.createdAt, new Date(before)) : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(limit);
    return rows.reverse().map(toChatMessage);
  }

  async send(
    user: AuthUser,
    conversationId: string,
    body: string,
  ): Promise<{ message: ChatMessage; recipientId: string }> {
    const conversation = await this.assertParticipant(user, conversationId);
    const message = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(messages)
        .values({ conversationId, senderId: user.id, body })
        .returning();
      if (!row) throw new Error('Message insert returned no row');
      await tx
        .update(conversations)
        .set({ lastMessageAt: row.createdAt })
        .where(eq(conversations.id, conversationId));
      return row;
    });
    const recipientId =
      conversation.tenantId === user.id ? conversation.agentId : conversation.tenantId;
    return { message: toChatMessage(message), recipientId };
  }

  /** Marks the other party's messages as read; returns how many changed. */
  async markRead(user: AuthUser, conversationId: string): Promise<number> {
    await this.assertParticipant(user, conversationId);
    const updated = await this.db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          ne(messages.senderId, user.id),
          isNull(messages.readAt),
        ),
      )
      .returning({ id: messages.id });
    return updated.length;
  }

  async unreadTotal(user: AuthUser): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(and(participantOf(user), ne(messages.senderId, user.id), isNull(messages.readAt)));
    return row?.total ?? 0;
  }

  async assertParticipant(user: AuthUser, conversationId: string): Promise<ConversationRow> {
    const [conversation] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    if (!conversation) throw new NotFoundException('Conversation not found');
    if (conversation.tenantId !== user.id && conversation.agentId !== user.id) {
      throw new ForbiddenException('You are not part of this conversation');
    }
    return conversation;
  }

  private summaries(user: AuthUser) {
    const lastMessage = (column: string) =>
      sql<
        string | null
      >`(select ${sql.raw(column)} from ${messages} m where m.conversation_id = ${conversations.id} order by m.created_at desc limit 1)`;
    return this.db
      .select({
        conversation: conversations,
        listing: {
          id: listings.id,
          titleEn: listings.titleEn,
          titleAr: listings.titleAr,
          area: listings.area,
          annualRent: listings.annualRent,
          images: listings.images,
        },
        tenant: { id: tenantUser.id, name: tenantUser.name },
        agent: { id: agentUser.id, name: agentUser.name, agencyName: agentUser.agencyName },
        lastBody: lastMessage('m.body'),
        lastSenderId: lastMessage('m.sender_id::text'),
        lastCreatedAt: lastMessage(
          `to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
        ),
        unreadCount:
          sql<number>`(select count(*) from ${messages} m where m.conversation_id = ${conversations.id} and m.sender_id <> ${user.id} and m.read_at is null)`.mapWith(
            Number,
          ),
      })
      .from(conversations)
      .innerJoin(listings, eq(listings.id, conversations.listingId))
      .innerJoin(tenantUser, eq(tenantUser.id, conversations.tenantId))
      .innerJoin(agentUser, eq(agentUser.id, conversations.agentId))
      .where(participantOf(user))
      .$dynamic();
  }
}

type SummaryRow = Awaited<ReturnType<ChatService['summaries']>>[number];

const participantOf = (user: AuthUser) =>
  or(eq(conversations.tenantId, user.id), eq(conversations.agentId, user.id));

function toSummary(row: SummaryRow, user: AuthUser): ConversationSummary {
  const isTenant = row.conversation.tenantId === user.id;
  return {
    id: row.conversation.id,
    listing: {
      id: row.listing.id,
      titleEn: row.listing.titleEn,
      titleAr: row.listing.titleAr,
      area: row.listing.area,
      annualRent: row.listing.annualRent,
      image: row.listing.images[0] ?? null,
    },
    counterpart: isTenant
      ? { id: row.agent.id, name: row.agent.name, agencyName: row.agent.agencyName, role: 'agent' }
      : { id: row.tenant.id, name: row.tenant.name, agencyName: null, role: 'tenant' },
    lastMessage:
      row.lastBody && row.lastSenderId && row.lastCreatedAt
        ? { body: row.lastBody, senderId: row.lastSenderId, createdAt: row.lastCreatedAt }
        : null,
    unreadCount: row.unreadCount,
    lastMessageAt: row.conversation.lastMessageAt.toISOString(),
  };
}

const toChatMessage = (row: MessageRow): ChatMessage => ({
  id: row.id,
  conversationId: row.conversationId,
  senderId: row.senderId,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
  readAt: row.readAt?.toISOString() ?? null,
});
