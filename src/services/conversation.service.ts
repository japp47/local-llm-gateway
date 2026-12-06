import type { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { QueueFullError, type Semaphore } from '../lib/semaphore.js';
import type { TokenCounter } from '../lib/tokens.js';
import type { Metrics } from '../plugins/metrics.js';
import {
  ProviderError,
  type ChatEvent,
  type ChatMessage,
  type ChatRequest,
  type LLMProvider,
} from '../providers/types.js';
import type { ConversationsStore, GenerationsStore, MessagesStore } from '../storage/index.js';
import { buildContext, ContextTooLargeError } from './context-builder.js';
import type { ModelsService } from './models.service.js';
import { fromProviderError } from './provider-errors.js';
import { classifyWhere, receiptFromGeneration, type ReceiptJson } from './receipt.js';

export interface StartInfo {
  requestId: string;
  conversationId: string;
  userMessageId: string;
  model: string;
}

export type ServerEvent =
  | { type: 'delta'; text: string }
  | { type: 'error'; code: string; message: string; hint?: string }
  | {
      type: 'meta';
      provider: string;
      model: string;
      promptTokens: number;
      completionTokens: number;
      usageSource: 'provider' | 'estimated';
      queueWaitMs: number;
      ttftMs: number | null;
      generationMs: number;
      totalMs: number;
      contextUsed: number;
      contextBudget: number;
      droppedMessages: number;
      /** The context size asked of the provider, in tokens (Ollama's num_ctx). */
      contextWindow: number;
      /** Where the answer was made, what was sent, who asked: null only if it can't be told. */
      receipt: ReceiptJson | null;
    }
  | { type: 'done'; assistantMessageId: string | null; status: 'complete' | 'partial' | 'error' };

export interface Sink {
  /** Called once, right before the first byte is sent. Failures before this point become HTTP errors. */
  begin(info: StartInfo): Promise<void>;
  event(e: ServerEvent): Promise<void>;
}

export interface SendParams {
  userId: string;
  conversationId: string;
  content: string;
  model?: string;
  temperature?: number;
  requestId: string;
  /** Who asked, for the privacy receipt: an API key (its label) or a browser session (its device). */
  client: { kind: 'key' | 'session'; name: string | null };
  signal: AbortSignal;
  log: { warn(obj: object, msg: string): void };
}

export interface ConversationServiceDeps {
  config: config;
  provider: LLMProvider;
  models: ModelsService;
  limiter: Semaphore;
  metrics: Metrics;
  counter: TokenCounter;
  conversations: ConversationsStore;
  messages: MessagesStore;
  generations: GenerationsStore;
  /** Where conversations are stored, for receipts: SQLite on this computer, or a server's Postgres. */
  savedOn: 'this_computer' | 'server';
  /** Called after each complete answer; used to check how the model fits in memory. */
  onAnswered?: (model: string) => void;
}

export class ConversationService {
  constructor(private readonly d: ConversationServiceDeps) {}

  async sendMessage(p: SendParams, sink: Sink): Promise<void> {
    const { config } = this.d;
    const requestStart = performance.now();

    const conv = await this.d.conversations.get(p.userId, p.conversationId);
    if (!conv) throw new AppError(404, 'conversation_not_found', 'conversation not found');

    const model = p.model ?? conv.defaultModel;
    await this.d.models.check(model);
    // Where the message will be answered. The provider's only outbound connection is
    // OLLAMA_URL; a cloud model there forwards to ollama.com (and check() refuses it unless
    // CLOUD_MODELS=allow).
    const described = await this.d.models.describe(model);
    const place = classifyWhere(config.OLLAMA_URL, {
      name: model,
      remoteHost: described.remoteHost,
    });

    // One in-flight generation per conversation (lease survives crashes by expiring).
    if (!(await this.d.conversations.acquireLease(conv.id, config.LEASE_SECONDS))) {
      throw new AppError(409, 'conversation_busy', 'a generation is already running here');
    }

    // The provider gets its own signal: cancelled when the client goes away, and also when this
    // request ends for any other reason, so an opened Ollama stream is never left running.
    const upstream = new AbortController();
    const cancelUpstream = () => upstream.abort();
    p.signal.addEventListener('abort', cancelUpstream, { once: true });

    let releaseSlot: (() => void) | undefined;
    try {
      const history = await this.d.messages.listRecent(conv.id, config.MAX_HISTORY_MESSAGES);
      const historyMessages: ChatMessage[] = history
        .filter((m) => m.status !== 'error' && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      // One number for both: the gateway fits the conversation into it, and Ollama loads the
      // model with it. If they differed, Ollama would silently cut the start of the prompt.
      const contextWindow = config.MODEL_CONTEXT_TOKENS;
      let ctx;
      try {
        ctx = buildContext({
          systemPrompt: conv.systemPrompt,
          history: historyMessages,
          userMessage: { role: 'user', content: p.content },
          maxContextTokens: contextWindow,
          reserveOutputTokens: config.RESERVE_OUTPUT_TOKENS,
          counter: this.d.counter,
        });
      } catch (err) {
        if (err instanceof ContextTooLargeError) {
          throw new AppError(413, 'context_too_large', err.message);
        }
        throw err;
      }

      // Admission control. Rejecting here (before persisting anything) keeps retries clean.
      const queueStart = performance.now();
      releaseSlot = await this.acquireSlot(p.signal);
      const queueWaitMs = Math.round(performance.now() - queueStart);

      // Open the provider stream before saving anything or replying 200. It waits only for
      // Ollama's headers (sent once the model is loaded), so a stopped Ollama or a missing
      // model becomes a clean HTTP error with nothing saved, and a retry starts fresh.
      const started = performance.now();
      const stream = await this.open(
        {
          model,
          messages: ctx.messages,
          contextWindow,
          temperature: p.temperature,
          signal: upstream.signal,
        },
        p,
      );

      const userMsg = await this.d.messages.add({
        conversationId: conv.id,
        role: 'user',
        content: p.content,
      });
      await sink.begin({
        requestId: p.requestId,
        conversationId: conv.id,
        userMessageId: userMsg.id,
        model,
      });

      // ---- generation ----
      // TTFT counts from opening the stream, so it includes loading the model.
      let text = '';
      let ttftMs: number | null = null;
      let usage: { promptTokens: number; completionTokens: number } | undefined;
      let status: 'complete' | 'partial' | 'error' = 'complete';
      let errorCode: string | null = null;

      try {
        for await (const ev of stream) {
          if (ev.type === 'delta') {
            if (ttftMs === null) {
              ttftMs = Math.round(performance.now() - started);
              this.d.metrics.ttft.observe({ model }, ttftMs / 1000);
            }
            text += ev.text;
            await sink.event({ type: 'delta', text: ev.text });
          } else if (ev.type === 'usage') {
            usage = { promptTokens: ev.promptTokens, completionTokens: ev.completionTokens };
          }
        }
      } catch (err) {
        const known = err instanceof ProviderError ? err : null;
        errorCode = p.signal.aborted ? 'aborted' : (known?.code ?? 'internal_error');
        status = text ? 'partial' : 'error';
        p.log.warn(
          { err: (err as Error).message, detail: known?.detail, errorCode },
          'generation failed',
        );
        if (errorCode !== 'aborted') {
          await sink.event({
            type: 'error',
            code: errorCode,
            message: known?.message ?? 'Something went wrong while answering.',
            ...(known?.hint ? { hint: known.hint } : {}),
          });
        }
      }

      const generationMs = Math.round(performance.now() - started);
      releaseSlot(); // the slot guards the GPU, not the database
      releaseSlot = undefined;

      // ---- persistence ----
      const assistantMsg = text
        ? await this.d.messages.add({
            conversationId: conv.id,
            role: 'assistant',
            content: text,
            status,
            model,
          })
        : null;

      const usageSource = usage ? 'provider' : 'estimated';
      const promptTokens = usage?.promptTokens ?? ctx.promptTokensEstimate;
      const completionTokens = usage?.completionTokens ?? this.d.counter.count(text);
      const totalMs = Math.round(performance.now() - requestStart);

      const generation = await this.d.generations.add({
        requestId: p.requestId,
        userId: p.userId,
        conversationId: conv.id,
        messageId: assistantMsg?.id ?? null,
        provider: this.d.provider.name,
        model,
        promptTokens,
        completionTokens,
        estPromptTokens: ctx.promptTokensEstimate,
        queueWaitMs,
        ttftMs,
        generationMs,
        totalMs,
        status,
        errorCode,
        location: place.where,
        endpointHost: place.host,
        modelDigest: described.digest ?? null,
        sentMessages: ctx.messages.filter((m) => m.role !== 'system').length,
        droppedMessages: ctx.droppedMessages,
        clientKind: p.client.kind,
        clientName: p.client.name,
        contextWindow,
      });
      await this.d.conversations.touch(conv.id, p.content.replace(/\s+/g, ' ').trim().slice(0, 60));

      this.d.metrics.duration.observe({ model, status }, generationMs / 1000);
      this.d.metrics.tokens.inc({ model, kind: 'prompt' }, promptTokens);
      this.d.metrics.tokens.inc({ model, kind: 'completion' }, completionTokens);

      await sink.event({
        type: 'meta',
        provider: this.d.provider.name,
        model,
        promptTokens,
        completionTokens,
        usageSource,
        queueWaitMs,
        ttftMs,
        generationMs,
        totalMs,
        contextUsed: ctx.promptTokensEstimate,
        contextBudget: ctx.budget,
        droppedMessages: ctx.droppedMessages,
        contextWindow,
        receipt: receiptFromGeneration(generation, this.d.savedOn),
      });
      await sink.event({ type: 'done', assistantMessageId: assistantMsg?.id ?? null, status });
      if (status === 'complete') this.d.onAnswered?.(model);
    } finally {
      p.signal.removeEventListener('abort', cancelUpstream);
      upstream.abort(); // no-op once the stream was fully read
      releaseSlot?.();
      await this.d.conversations.releaseLease(conv.id).catch(() => {});
    }
  }

  private async open(request: ChatRequest, p: SendParams): Promise<AsyncIterable<ChatEvent>> {
    try {
      return await this.d.provider.chat(request);
    } catch (err) {
      if (p.signal.aborted) throw new AppError(504, 'cancelled', 'request cancelled or timed out');
      if (!(err instanceof ProviderError)) throw err;
      p.log.warn({ errorCode: err.code, detail: err.detail }, 'provider refused the request');
      this.d.metrics.rejected.inc({ reason: err.code });
      throw fromProviderError(err);
    }
  }

  private async acquireSlot(signal: AbortSignal): Promise<() => void> {
    try {
      return await this.d.limiter.acquire(signal);
    } catch (err) {
      if (err instanceof QueueFullError) {
        this.d.metrics.rejected.inc({ reason: 'queue_full' });
        throw new AppError(503, 'server_busy', 'The assistant is busy with other questions.', {
          headers: { 'retry-after': '5' },
          hint: 'Try again in a few seconds.',
        });
      }
      throw new AppError(504, 'cancelled', 'request cancelled or timed out while queued');
    }
  }
}
