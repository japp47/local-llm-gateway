import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { buildApp, type Deps } from '../src/app.js';
import { createConfig } from '../src/config.js';
import { generateApiKey, sha256 } from '../src/lib/hash.js';
import type { ChatEvent, ChatRequest, LLMProvider, ProviderError } from '../src/providers/types.js';
import type { Storage } from '../src/storage/index.js';
import { createPostgresStorage } from '../src/storage/postgres/index.js';
import { createSqliteStorage } from '../src/storage/sqlite/index.js';

/** A tiny stand-in for the built web page, so tests don't depend on `npm run build:web`. */
export const FIXTURE_WEB_ROOT = fileURLToPath(new URL('./fixtures/web', import.meta.url));

/** Stand-ins for this machine's network names: a Wi-Fi address and a Tailscale name. */
export const PHONE_IP = '192.168.1.20';
export const TAILSCALE_NAME = 'mac.tail1234.ts.net';
export const TEST_NETWORK_HOSTS = [PHONE_IP, TAILSCALE_NAME];

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://llmgw:llmgw@127.0.0.1:5432/llmgw_test';

/** Which storage backend the shared integration suite runs against. */
export const TEST_BACKEND = process.env.TEST_BACKEND ?? 'postgres';

export interface FakeScript {
  chunks: string[];
  failAfter?: number; // throw after emitting this many chunks
  refuse?: ProviderError; // reject when opening, like a stopped Ollama or a missing model
  usage?: { promptTokens: number; completionTokens: number };
}

/** Scriptable provider: records calls, can fail midway, and can be held open. */
export class FakeProvider implements LLMProvider {
  readonly name = 'fake';
  calls: ChatRequest[] = [];
  script: FakeScript = { chunks: ['Hello', ' world'] };
  started: Promise<void>;
  private markStarted!: () => void;
  private gate: Promise<void> | null = null;
  private openGate: (() => void) | null = null;

  constructor() {
    this.started = new Promise<void>((r) => (this.markStarted = r));
  }

  hold() {
    this.gate = new Promise<void>((r) => (this.openGate = r));
  }
  release() {
    this.openGate?.();
  }

  async chat(req: ChatRequest): Promise<AsyncIterable<ChatEvent>> {
    this.calls.push(req);
    if (this.script.refuse) throw this.script.refuse;
    return this.stream(req);
  }

  private async *stream(req: ChatRequest): AsyncGenerator<ChatEvent> {
    this.markStarted(); // the stream is open: the user message is saved by now
    if (this.gate) await this.gate;
    let i = 0;
    for (const text of this.script.chunks) {
      if (req.signal?.aborted) throw new Error('aborted');
      if (this.script.failAfter !== undefined && i >= this.script.failAfter)
        throw new Error('boom');
      yield { type: 'delta', text };
      i++;
    }
    if (this.script.usage) yield { type: 'usage', ...this.script.usage };
    yield { type: 'done', finishReason: 'stop' };
  }
}

let migrated = false;

/** A migrated, empty storage for one test app. */
async function createTestStorage(): Promise<Storage> {
  if (TEST_BACKEND === 'postgres') {
    const storage = createPostgresStorage(TEST_DB_URL);
    if (!migrated) {
      await storage.migrate();
      migrated = true;
    }
    await storage.db.execute(
      sql`truncate table generations, messages, conversations, api_keys, users restart identity cascade`,
    );
    return storage;
  }
  if (TEST_BACKEND === 'sqlite') {
    const storage = createSqliteStorage(':memory:'); // private and empty for every app
    await storage.migrate();
    return storage;
  }
  throw new Error(`TEST_BACKEND=${TEST_BACKEND} is not supported (expected: postgres or sqlite)`);
}

export async function makeTestApp(provider?: LLMProvider, env: Record<string, string> = {}) {
  const storage = await createTestStorage();

  const config = createConfig({
    DATABASE_URL: TEST_DB_URL,
    LOG_LEVEL: 'silent',
    ALLOWED_MODELS: 'fake-model,other-model',
    DEFAULT_MODEL: 'fake-model',
    ...env,
  });
  const { app, deps, routes } = await buildApp({
    config,
    provider,
    storage,
    webRoot: FIXTURE_WEB_ROOT,
    networkHosts: TEST_NETWORK_HOSTS,
  });

  return {
    app,
    deps,
    routes,
    addUser: (email: string) => addUser(deps, email),
    close: async () => {
      await app.close();
      await storage.close();
    },
  };
}

export async function addUser(deps: Deps, email: string) {
  const user = await deps.repos.users.create(email);
  const key = generateApiKey();
  const apiKey = await deps.repos.apiKeys.create(user.id, sha256(key));
  return { userId: user.id, keyId: apiKey.id, key, headers: { authorization: `Bearer ${key}` } };
}

export function parseSse(payload: string) {
  return payload
    .split('\n\n')
    .filter((b) => b.trim())
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block)?.[1] ?? '';
      const data = /^data: (.+)$/m.exec(block)?.[1];
      return { event, data: data ? (JSON.parse(data) as Record<string, any>) : {} };
    });
}

export async function waitFor(cond: () => boolean | Promise<boolean>, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('waitFor timed out');
}
