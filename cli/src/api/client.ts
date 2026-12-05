import { ApiError, ConnectionError, toApiError } from './errors.js';
import { consumeStream } from './stream.js';
import { startHint } from '../gateway-files.js';
import type {
  ApiClientConfig,
  Conversation,
  ConversationPage,
  CreateConversationInput,
  ForkedConversation,
  ForkConversationInput,
  ModelList,
  ModelInfo,
  SendMessageInput,
  Stats,
  StreamHandlers,
  StreamResult,
  Transcript,
  TranscriptPage,
  BackupSummary,
  Device,
  PhoneInfo,
  CurrentUser,
} from './types.js';

interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  accept?: string;
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

export class ApiClient {
  constructor(
    private readonly cfg: ApiClientConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request(
    method: string,
    path: string,
    opts: RequestOptions = {},
  ): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.cfg.baseUrl + path, {
        method,
        headers: {
          authorization: `Bearer ${this.cfg.apiKey}`,
          accept: opts.accept ?? 'application/json',
          ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: opts.signal,
      });
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new ConnectionError(
        `The assistant isn't running at ${this.cfg.baseUrl}.\n  → Start it with: ${startHint()}`,
      );
    }
    if (!response.ok) throw await toApiError(response);
    return response;
  }

  private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.request(method, path, { body });
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  /** Pass the previous page's `nextCursor` to continue. */
  listConversations(limit = 20, cursor?: string) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set('cursor', cursor);
    return this.json<ConversationPage>('GET', `/v1/conversations?${query}`);
  }

  /**
   * Loads the whole transcript. The gateway sends long conversations in pages;
   * this follows them so callers (show, resume, fork numbering) always see every message.
   */
  async getConversation(id: string): Promise<Transcript> {
    const messages: Transcript['messages'] = [];
    let first: TranscriptPage | undefined;
    let after = 0;

    for (let page = 0; page < 1000; page++) {
      const query = new URLSearchParams({ after: String(after), limit: '500' });
      const t = await this.json<TranscriptPage>(
        'GET',
        `/v1/conversations/${encodeURIComponent(id)}?${query}`,
      );
      first ??= t;
      messages.push(...t.messages);
      if (t.nextAfter === null || t.nextAfter === undefined) break;
      after = t.nextAfter;
    }

    const { nextAfter: _next, ...transcript } = first!;
    return { ...transcript, messages };
  }

  createConversation(body: CreateConversationInput) {
    return this.json<Conversation>('POST', '/v1/conversations', body);
  }

  renameConversation(id: string, title: string) {
    return this.json<Conversation>('PATCH', `/v1/conversations/${encodeURIComponent(id)}`, {
      title,
    });
  }

  deleteConversation(id: string) {
    return this.json<void>('DELETE', `/v1/conversations/${encodeURIComponent(id)}`);
  }

  forkConversation(id: string, body: ForkConversationInput) {
    return this.json<ForkedConversation>(
      'POST',
      `/v1/conversations/${encodeURIComponent(id)}/forks`,
      body,
    );
  }

  me() {
    return this.json<CurrentUser>('GET', '/v1/me');
  }

  /** A one-time code that signs the web page in (60 seconds, works once). API key only. */
  webCode(purpose: 'open' | 'pair' = 'open') {
    return this.json<{ code: string; expiresAt: string }>('POST', '/v1/web/codes', { purpose });
  }

  /** How a phone can reach this gateway (Wi-Fi addresses, Tailscale), and whether we may pair. */
  phoneInfo() {
    return this.json<PhoneInfo>('GET', '/v1/web/phone');
  }

  devices() {
    return this.json<{ data: Device[] }>('GET', '/v1/web/sessions');
  }

  revokeDevice(id: string) {
    return this.json<void>('DELETE', `/v1/web/sessions/${encodeURIComponent(id)}`);
  }

  /** Asks the gateway to write a checked backup into its data folder. Single-user mode. */
  backup() {
    return this.json<BackupSummary>('POST', '/v1/backup');
  }

  models() {
    return this.json<ModelList>('GET', '/v1/models');
  }

  defaultModel() {
    return this.json<ModelInfo>('GET', '/v1/model');
  }

  stats(hours = 24, recent = 5) {
    const query = new URLSearchParams({ hours: String(hours), recent: String(recent) });
    return this.json<Stats>('GET', `/v1/stats?${query}`);
  }

  /** Sends a message and consumes the SSE reply. Pre-stream failures throw ApiError. */
  async streamMessage(
    id: string,
    body: SendMessageInput,
    handlers: StreamHandlers = {},
    signal?: AbortSignal,
  ): Promise<StreamResult> {
    try {
      const response = await this.request(
        'POST',
        `/v1/conversations/${encodeURIComponent(id)}/messages`,
        { body, signal, accept: 'text/event-stream' },
      );
      return await consumeStream(response, handlers, signal);
    } catch (error) {
      if (isAbort(error) || signal?.aborted) {
        return { text: '', status: 'partial', aborted: true, incomplete: false };
      }
      throw error;
    }
  }
}
