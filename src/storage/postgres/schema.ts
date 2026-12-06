import {
  bigserial,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  keyHash: text('key_hash').notNull().unique(), // SHA-256 of the raw key; raw key is shown once
  label: text('label'),
  createdAt: ts('created_at').notNull().defaultNow(),
  revokedAt: ts('revoked_at'),
});

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    title: text('title'),
    defaultModel: text('default_model').notNull(),
    systemPrompt: text('system_prompt'),
    parentConversationId: uuid('parent_conversation_id').references(
      (): AnyPgColumn => conversations.id,
      { onDelete: 'set null' },
    ),
    forkedFromMessageId: uuid('forked_from_message_id').references((): AnyPgColumn => messages.id, {
      onDelete: 'set null',
    }),
    leaseUntil: ts('lease_until'), // one in-flight generation per conversation
    createdAt: ts('created_at').notNull().defaultNow(),
    // Millisecond precision: it is the list cursor, and a JS Date (and JSON) only keeps ms.
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index('conversations_user_updated_idx').on(t.userId, t.updatedAt),
    index('conversations_parent_idx').on(t.parentConversationId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seq: bigserial('seq', { mode: 'number' }).notNull(), // strict ordering key
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // system | user | assistant | tool
    content: text('content').notNull(),
    status: text('status').notNull().default('complete'), // complete | partial | error
    model: text('model'), // the model that produced an assistant message
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('messages_conv_seq_idx').on(t.conversationId, t.seq)],
);

// One row per generation attempt: the operational dataset (latency, tokens, failures).
export const generations = pgTable(
  'generations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: text('request_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptTokens: integer('prompt_tokens'),
    completionTokens: integer('completion_tokens'),
    estPromptTokens: integer('est_prompt_tokens'), // our estimate, to calibrate the counter
    queueWaitMs: integer('queue_wait_ms'),
    ttftMs: integer('ttft_ms'),
    generationMs: integer('generation_ms'),
    totalMs: integer('total_ms'),
    status: text('status').notNull(), // complete | partial | error
    errorCode: text('error_code'),
    // The privacy receipt (docs/specs/privacy-receipt.md); null on rows from before it.
    location: text('location'), // this_computer | your_network | internet
    endpointHost: text('endpoint_host'),
    modelDigest: text('model_digest'),
    sentMessages: integer('sent_messages'),
    droppedMessages: integer('dropped_messages'),
    clientKind: text('client_kind'), // key | session
    clientName: text('client_name'), // key label or device name, as it was then
    // Context size the gateway asked Ollama for (num_ctx); null on rows from before it was sent.
    contextWindow: integer('context_window'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('generations_user_created_idx').on(t.userId, t.createdAt),
    index('generations_request_idx').on(t.requestId),
    index('generations_message_idx').on(t.messageId), // receipts for a transcript page
  ],
);
// Browser sign-in (web chat). Only hashes are stored, like API keys.
// A one-time code (from `llm open`) is exchanged once for a session cookie.
export const webCodes = pgTable('web_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  codeHash: text('code_hash').notNull().unique(),
  // 'open': `llm open` on this computer (60 s, redeemable only locally); 'pair': a phone (5 min)
  purpose: text('purpose').notNull().default('open'),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const webSessions = pgTable(
  'web_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    deviceName: text('device_name'), // "iPhone", "Mac": shown in the devices list
    // 'local': signed in on the computer running the assistant; 'network': a paired phone
    createdFrom: text('created_from').notNull().default('local'),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull(),
    expiresAt: ts('expires_at').notNull(), // slides forward with use (idle timeout)
    revokedAt: ts('revoked_at'),
  },
  (t) => [index('web_sessions_user_idx').on(t.userId)],
);
