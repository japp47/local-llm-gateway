import {
  classifyFetchFailure,
  classifyHttpFailure,
  classifyStreamFailure,
} from './ollama-errors.js';
import type { ChatEvent, ChatRequest, LLMProvider } from './types.js';

interface ChunkJson {
  choices?: Array<{ delta?: { content?: string | null }; finish_reason?: string | null }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

/** Pure parser for one SSE line from an OpenAI-compatible stream. */
export function parseSseLine(line: string): ChatEvent[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return [];
  const data = trimmed.slice(5).trim();
  if (!data || data === '[DONE]') return [];

  let json: ChunkJson;
  try {
    json = JSON.parse(data) as ChunkJson;
  } catch {
    return [];
  }

  const events: ChatEvent[] = [];
  const choice = json.choices?.[0];
  if (choice?.delta?.content) events.push({ type: 'delta', text: choice.delta.content });
  if (choice?.finish_reason) events.push({ type: 'done', finishReason: choice.finish_reason });
  if (json.usage) {
    events.push({
      type: 'usage',
      promptTokens: json.usage.prompt_tokens ?? 0,
      completionTokens: json.usage.completion_tokens ?? 0,
    });
  }
  return events;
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
      res = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          stream: true,
          stream_options: { include_usage: true },
          temperature: req.temperature,
          max_tokens: req.maxTokens,
        }),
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
   */
  private async *stream(res: Response, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const decoder = new TextDecoder();
    let buf = '';
    let finished = false;
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(chunk, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          for (const ev of parseSseLine(line)) {
            if (ev.type === 'done') finished = true;
            yield ev;
          }
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      throw classifyStreamFailure(err);
    }
    for (const ev of parseSseLine(buf)) {
      if (ev.type === 'done') finished = true;
      yield ev;
    }
    if (!finished) yield { type: 'done', finishReason: null };
  }
}
