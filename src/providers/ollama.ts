// Talks to Ollama's native chat API (/api/chat). The native API, unlike Ollama's
// OpenAI-compatible one, lets the gateway set the context size (`options.num_ctx`), so Ollama
// loads the model with exactly the window the gateway fits the conversation into.
import { z } from 'zod';
import {
  classifyFetchFailure,
  classifyHttpFailure,
  classifyStreamFailure,
  modelStopped,
  unreadableReply,
} from './ollama-errors.js';
import type { ChatEvent, ChatRequest, LLMProvider } from './types.js';

const CHAT_PATH = '/api/chat';

/**
 * One line of the stream. Loose on purpose: Ollama adds fields over time, and the ones the
 * gateway does not use (timings, `thinking`) must not break parsing.
 */
const NativeChatChunk = z.looseObject({
  message: z.looseObject({ content: z.string().optional() }).optional(),
  done: z.boolean().optional(),
  done_reason: z.string().optional(),
  prompt_eval_count: z.number().int().nonnegative().optional(),
  eval_count: z.number().int().nonnegative().optional(),
  error: z.string().optional(),
});
type NativeChatChunk = z.infer<typeof NativeChatChunk>;

/**
 * The log gets which fields were wrong and how long the line was, never the line itself:
 * it can hold the model's answer, and message content is never logged.
 */
function readChunk(line: string): NativeChatChunk {
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    throw unreadableReply(`not JSON (${line.length} characters)`);
  }
  const parsed = NativeChatChunk.safeParse(json);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(line)'}: ${issue.code}`,
    );
    throw unreadableReply(`unexpected shape (${line.length} characters): ${fields.join('; ')}`);
  }
  return parsed.data;
}

/** Turns the final line's counts into usage, or nothing, so the gateway falls back to its estimate. */
function usageOf(chunk: NativeChatChunk): ChatEvent[] {
  if (chunk.prompt_eval_count === undefined || chunk.eval_count === undefined) return [];
  return [
    { type: 'usage', promptTokens: chunk.prompt_eval_count, completionTokens: chunk.eval_count },
  ];
}

/**
 * Pure parser for one NDJSON line of /api/chat. A thinking model's `message.thinking` is
 * ignored, as Ollama's OpenAI-compatible API did: only the answer is shown and saved.
 * Throws a ProviderError for an error line (the model stopped) or a line it can't read.
 */
export function parseChatLine(line: string): ChatEvent[] {
  const trimmed = line.trim();
  if (!trimmed) return [];

  const chunk = readChunk(trimmed);
  if (chunk.error !== undefined) throw modelStopped(chunk.error);

  const events: ChatEvent[] = [];
  const text = chunk.message?.content;
  if (text) events.push({ type: 'delta', text });
  if (chunk.done) {
    events.push(...usageOf(chunk));
    events.push({ type: 'done', finishReason: chunk.done_reason ?? null });
  }
  return events;
}

function requestBody(req: ChatRequest): string {
  return JSON.stringify({
    model: req.model,
    messages: req.messages,
    stream: true,
    options: {
      num_ctx: req.contextWindow,
      temperature: req.temperature,
      num_predict: req.maxTokens,
    },
  });
}

export class OllamaProvider implements LLMProvider {
  readonly name = 'ollama';

  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /**
   * Waits for Ollama's response headers only. Ollama sends them after the model is loaded,
   * so "not installed", "too large" and "not running" all surface here, before any text.
   */
  async chat(req: ChatRequest): Promise<AsyncIterable<ChatEvent>> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${CHAT_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: requestBody(req),
        signal: req.signal,
      });
    } catch (err) {
      if (req.signal?.aborted) throw err; // the caller cancelled; not Ollama's fault
      throw classifyFetchFailure(err);
    }

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '');
      throw classifyHttpFailure(res.status, body, req.model);
    }
    return this.stream(res, req.signal);
  }

  /**
   * Takes the Response, not just its body: Node's fetch (undici) cancels the body of a Response
   * that is garbage-collected, and a cancelled body just ends, with no error. Holding only the
   * body let a garbage collection cut an answer short and have it saved as complete.
   *
   * An answer counts as finished only when Ollama's final line (`done: true`) arrived. A reply
   * that just ends is reported as the model stopping, so it is saved as partial, never complete.
   */
  private async *stream(res: Response, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const decoder = new TextDecoder();
    let buffer = '';
    let finished = false;
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          for (const event of parseChatLine(line)) {
            if (event.type === 'done') finished = true;
            yield event;
          }
        }
      }
      for (const event of parseChatLine(buffer + decoder.decode())) {
        if (event.type === 'done') finished = true;
        yield event;
      }
    } catch (err) {
      if (finished) return; // the whole answer arrived; a broken connection after it changes nothing
      if (signal?.aborted) throw err;
      throw classifyStreamFailure(err);
    }
    if (!finished) throw modelStopped('the reply ended without its final line');
  }
}
