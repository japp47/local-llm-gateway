// SQLite schema for single-user mode. It mirrors storage/postgres/schema.ts table by table;
// the shared integration suite checks that both behave the same.
// Differences: ids are text UUIDs made in app code, timestamps are integer milliseconds,
// and messages.seq is the AUTOINCREMENT primary key (strictly increasing, never reused).
import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID());
const ms = (name: string) => integer(name, { mode: 'timestamp_ms' });
const createdAt = () =>
  ms('created_at')
    .notNull()
    .$defaultFn(() => new Date());

export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  createdAt: createdAt(),
});

export const apiKeys = sqliteTable('api_keys', {
  id: id(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  keyHash: text('key_hash').notNull().unique(), // SHA-256 of the raw key; raw key is shown once
  label: text('label'),
  createdAt: createdAt(),
  revokedAt: ms('revoked_at'),
});

export const conversations = sqliteTable(
  'conversations',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    title: text('title'),
    defaultModel: text('default_model').notNull(),
    systemPrompt: text('system_prompt'),
    parentConversationId: text('parent_conversation_id').references(
      (): AnySQLiteColumn => conversations.id,
      { onDelete: 'set null' },
    ),
    forkedFromMessageId: text('forked_from_message_id').references(
      (): AnySQLiteColumn => messages.id,
      { onDelete: 'set null' },
    ),
    leaseUntil: ms('lease_until'), // one in-flight generation per conversation
    createdAt: createdAt(),
    updatedAt: ms('updated_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('conversations_user_updated_idx').on(t.userId, t.updatedAt),
    index('conversations_parent_idx').on(t.parentConversationId),
  ],
);

export const messages = sqliteTable(
  'messages',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }), // strict ordering key
    id: text('id')
      .notNull()
      .unique()
      .$defaultFn(() => randomUUID()),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // system | user | assistant | tool
    content: text('content').notNull(),
    status: text('status').notNull().default('complete'), // complete | partial | error
    model: text('model'), // the model that produced an assistant message
    createdAt: createdAt(),
  },
  (t) => [index('messages_conv_seq_idx').on(t.conversationId, t.seq)],
);

// One row per generation attempt: the operational dataset (latency, tokens, failures).
export const generations = sqliteTable(
  'generations',
  {
    id: id(),
    requestId: text('request_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    conversationId: text('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    messageId: text('message_id'),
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
    createdAt: createdAt(),
  },
  (t) => [
    index('generations_user_created_idx').on(t.userId, t.createdAt),
    index('generations_request_idx').on(t.requestId),
    index('generations_message_idx').on(t.messageId), // receipts for a transcript page
  ],
);

// Browser sign-in (web chat). Mirrors the Postgres tables; only hashes are stored.
export const webCodes = sqliteTable('web_codes', {
  id: id(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  codeHash: text('code_hash').notNull().unique(),
  // 'open': `llm open` on this computer (60 s, redeemable only locally); 'pair': a phone (5 min)
  purpose: text('purpose').notNull().default('open'),
  expiresAt: ms('expires_at').notNull(),
  usedAt: ms('used_at'),
  createdAt: createdAt(),
});

export const webSessions = sqliteTable(
  'web_sessions',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    deviceName: text('device_name'), // "iPhone", "Mac": shown in the devices list
    // 'local': signed in on the computer running the assistant; 'network': a paired phone
    createdFrom: text('created_from').notNull().default('local'),
    createdAt: createdAt(),
    lastSeenAt: ms('last_seen_at').notNull(),
    expiresAt: ms('expires_at').notNull(), // slides forward with use (idle timeout)
    revokedAt: ms('revoked_at'),
  },
  (t) => [index('web_sessions_user_idx').on(t.userId)],
);
