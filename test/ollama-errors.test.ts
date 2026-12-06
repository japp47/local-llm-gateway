import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OllamaProvider } from '../src/providers/ollama.js';
import {
  classifyFetchFailure,
  classifyHttpFailure,
  classifyStreamFailure,
  unreadableReply,
} from '../src/providers/ollama-errors.js';
import { OllamaModels, parseArchitecture } from '../src/providers/ollama-models.js';
import { ProviderError } from '../src/providers/types.js';
import { fitWarnings } from '../src/services/model-fit.js';

const FIXTURES = new URL('./fixtures/ollama-native/', import.meta.url);
const CONTEXT_WINDOW = 4096;

function fixture(name: string): string {
  return readFileSync(new URL(name, FIXTURES), 'utf8');
}

/** A fetch that answers every request with one streamed NDJSON body, and records the request. */
function replyingWith(body: string, requests: Array<{ url: string; body: unknown }> = []) {
  return (async (url: string, init?: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
  }) as typeof fetch;
}

async function readAll(stream: AsyncIterable<unknown>): Promise<unknown[]> {
  const events: unknown[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

async function streamError(stream: AsyncIterable<unknown>): Promise<ProviderError> {
  try {
    await readAll(stream);
  } catch (error) {
    if (error instanceof ProviderError) return error;
    throw error;
  }
  throw new Error('Expected the stream to fail');
}

/** What Node's fetch throws when nothing listens on the port. */
const refused = () =>
  Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });

describe('classifying Ollama failures', () => {
  it('connection refused or a timeout means Ollama is not running', () => {
    expect(classifyFetchFailure(refused())).toMatchObject({
      code: 'ollama_unavailable',
      message: "Ollama isn't running.",
      hint: 'Open the Ollama app (or run: ollama serve), then try again.',
    });
    expect(classifyFetchFailure(Object.assign(new Error('t'), { name: 'TimeoutError' })).code).toBe(
      'ollama_unavailable',
    );
  });

  it("Ollama's native 404 body means the model was never downloaded", () => {
    const body = fixture('error-missing.json');

    expect(classifyHttpFailure(404, body, 'not-pulled-anywhere:1b').code).toBe(
      'model_not_installed',
    );
  });

  it('a 404 means the model was never downloaded', () => {
    const body = `{"error":{"message":"model 'qwen3:4b' not found","type":"not_found_error","param":null,"code":null}}`;
    expect(classifyHttpFailure(404, body, 'qwen3:4b')).toMatchObject({
      code: 'model_not_installed',
      message: "The model qwen3:4b isn't downloaded yet.",
      hint: 'Run: ollama pull qwen3:4b',
    });
  });

  it("Ollama's memory refusal means the model is too large right now", () => {
    const body =
      '{"error":{"message":"model requires more system memory (17.5 GiB) than is available (9.8 GiB)"}}';
    expect(classifyHttpFailure(500, body, 'gemma4:12b').code).toBe('model_too_large');
  });

  it("Ollama's native memory refusal means the model is too large right now", () => {
    const body =
      '{"error":"model requires more system memory (17.5 GiB) than is available (9.8 GiB)"}';

    expect(classifyHttpFailure(500, body, 'gemma4:12b').code).toBe('model_too_large');
  });

  it('anything else is a generic provider error whose details stay out of the message', () => {
    const err = classifyHttpFailure(
      500,
      '{"error":"llama runner process has terminated: /private/var/x"}',
      'm',
    );
    expect(err.code).toBe('provider_error');
    expect(err.message).not.toContain('/private');
    expect(err.detail).toContain('/private'); // for the log
  });

  it('an unreadable reply says what to do', () => {
    expect(unreadableReply('x').hint).toBe('Update Ollama, then try again.');
  });

  it('a broken stream means the model stopped; known errors pass through', () => {
    expect(classifyStreamFailure(new Error('terminated')).code).toBe('model_stopped');
    const known = new ProviderError('model_too_large', 'x');
    expect(classifyStreamFailure(known)).toBe(known);
  });
});

describe('OllamaProvider.chat opens before streaming', () => {
  it('rejects with a classified error, before any text, when Ollama is down', async () => {
    const provider = new OllamaProvider('http://ollama', async () => {
      throw refused();
    });
    await expect(
      provider.chat({ model: 'm', messages: [], contextWindow: CONTEXT_WINDOW }),
    ).rejects.toMatchObject({
      code: 'ollama_unavailable',
    });
  });

  it('passes a caller cancellation through unchanged', async () => {
    const ac = new AbortController();
    ac.abort();
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const provider = new OllamaProvider('http://ollama', async () => {
      throw abortErr;
    });
    await expect(
      provider.chat({
        model: 'm',
        messages: [],
        contextWindow: CONTEXT_WINDOW,
        signal: ac.signal,
      }),
    ).rejects.toBe(abortErr);
  });
});

describe("OllamaProvider talks to Ollama's native chat API", () => {
  it('asks /api/chat for the context size the gateway plans for', async () => {
    const requests: Array<{ url: string; body: unknown }> = [];
    const provider = new OllamaProvider('http://ollama', replyingWith('', requests));

    await provider.chat({
      model: 'llama3.2:3b',
      messages: [{ role: 'user', content: 'hi' }],
      contextWindow: 8192,
      temperature: 0,
      maxTokens: 50,
    });

    expect(requests).toEqual([
      {
        url: 'http://ollama/api/chat',
        body: {
          model: 'llama3.2:3b',
          messages: [{ role: 'user', content: 'hi' }],
          stream: true,
          options: { num_ctx: 8192, temperature: 0, num_predict: 50 },
        },
      },
    ]);
  });

  it('streams the answer text, the real token counts, then done', async () => {
    const provider = new OllamaProvider(
      'http://ollama',
      replyingWith(fixture('chat-stream.ndjson')),
    );

    const events = await readAll(
      await provider.chat({ model: 'llama3.2:3b', messages: [], contextWindow: CONTEXT_WINDOW }),
    );

    expect(events.at(0)).toEqual({ type: 'delta', text: 'Hello' });
    expect(events.slice(-2)).toEqual([
      { type: 'usage', promptTokens: 31, completionTokens: 7 },
      { type: 'done', finishReason: 'stop' },
    ]);
  });

  it('says the model stopped when Ollama sends an error line mid-answer', async () => {
    const provider = new OllamaProvider(
      'http://ollama',
      replyingWith(fixture('chat-runner-killed.ndjson')),
    );
    const stream = await provider.chat({ model: 'm', messages: [], contextWindow: CONTEXT_WINDOW });

    const error = await streamError(stream);

    expect(error.code).toBe('model_stopped');
    expect(error.message).not.toContain('EOF');
    expect(error.detail).toContain('unexpected EOF');
  });

  it('says the model stopped when the reply ends without its final line', async () => {
    const withoutFinalLine = fixture('chat-stream.ndjson').trim().split('\n').slice(0, -1);
    const provider = new OllamaProvider('http://ollama', replyingWith(withoutFinalLine.join('\n')));
    const stream = await provider.chat({ model: 'm', messages: [], contextWindow: CONTEXT_WINDOW });

    expect((await streamError(stream)).code).toBe('model_stopped');
  });

  it('keeps a finished answer complete when the connection breaks after the final line', async () => {
    const encoder = new TextEncoder();
    let reads = 0;
    const breaksAfterFinalLine = new ReadableStream<Uint8Array>({
      pull(controller) {
        reads += 1;
        if (reads === 1) controller.enqueue(encoder.encode(fixture('chat-stream.ndjson')));
        else controller.error(new TypeError('terminated'));
      },
    });
    const provider = new OllamaProvider(
      'http://ollama',
      (async () => new Response(breaksAfterFinalLine)) as typeof fetch,
    );

    const events = await readAll(
      await provider.chat({ model: 'm', messages: [], contextWindow: CONTEXT_WINDOW }),
    );

    expect(events.at(-1)).toEqual({ type: 'done', finishReason: 'stop' });
  });

  it('reads a final line that has no newline after it', async () => {
    const noTrailingNewline = fixture('chat-stream.ndjson').trimEnd();
    const provider = new OllamaProvider('http://ollama', replyingWith(noTrailingNewline));

    const events = await readAll(
      await provider.chat({ model: 'm', messages: [], contextWindow: CONTEXT_WINDOW }),
    );

    expect(events.at(-1)).toEqual({ type: 'done', finishReason: 'stop' });
  });
});

describe('reading model metadata', () => {
  it('reads the KV-cache shape from /api/show model_info (llama3.2:3b, real values)', () => {
    expect(
      parseArchitecture({
        'general.architecture': 'llama',
        'llama.attention.head_count': 24,
        'llama.attention.head_count_kv': 8,
        'llama.attention.key_length': 128,
        'llama.attention.value_length': 128,
        'llama.block_count': 28,
        'llama.embedding_length': 3072,
      }),
    ).toEqual({ blockCount: 28, headCountKv: 8, keyLength: 128, valueLength: 128 });
  });

  it('derives the head size when key/value lengths are missing, and gives up on unknown shapes', () => {
    const info = {
      'general.architecture': 'x',
      'x.block_count': 2,
      'x.attention.head_count': 4,
      'x.embedding_length': 256,
    };
    expect(parseArchitecture(info)).toEqual({
      blockCount: 2,
      headCountKv: 4,
      keyLength: 64,
      valueLength: 64,
    });
    expect(parseArchitecture({ 'general.architecture': 'x' })).toBeUndefined();
    expect(parseArchitecture(undefined)).toBeUndefined();
  });

  it('lists installed models with capabilities, and survives one model failing /api/show', async () => {
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/tags')) {
        return Response.json({
          models: [
            { name: 'a:1', size: 10, digest: 'd1' },
            { name: 'b:1', size: 20, digest: 'd2' },
            {
              name: 'c:cloud',
              size: 384,
              digest: 'd3',
              remote_host: 'https://ollama.com:443',
              remote_model: 'c',
            },
          ],
        });
      }
      const { model } = JSON.parse(String(init?.body));
      if (model === 'b:1') return new Response('boom', { status: 500 });
      return Response.json({ capabilities: ['completion'], model_info: {} });
    }) as typeof fetch;
    expect(await new OllamaModels('http://o', fetchImpl).installed()).toEqual([
      { name: 'a:1', sizeBytes: 10, capabilities: ['completion'], arch: undefined, digest: 'd1' },
      { name: 'b:1', sizeBytes: 20, digest: 'd2' },
      // a cloud model: Ollama's remote_host is kept, so it can be blocked and named in receipts
      {
        name: 'c:cloud',
        sizeBytes: 384,
        capabilities: ['completion'],
        arch: undefined,
        digest: 'd3',
        remoteHost: 'https://ollama.com:443',
      },
    ]);
  });

  it('says Ollama is not running when listing fails to connect', async () => {
    const models = new OllamaModels('http://o', (async () => {
      throw refused();
    }) as typeof fetch);
    await expect(models.installed()).rejects.toMatchObject({ code: 'ollama_unavailable' });
  });
});

describe('fit warnings from /api/ps', () => {
  const loaded = {
    name: 'llama3.2:3b',
    sizeBytes: 2_548_417_166,
    vramBytes: 2_548_417_166,
    contextLength: 4096,
  };

  it('says nothing when the model is fully on the GPU with the planned context', () => {
    expect(fitWarnings(loaded, 4096)).toEqual([]);
    expect(fitWarnings(undefined, 4096)).toEqual([]);
  });

  it('warns when part of the model spilled to the CPU', () => {
    const [msg] = fitWarnings({ ...loaded, vramBytes: loaded.sizeBytes * 0.6 }, 4096);
    expect(msg).toContain('60% on the GPU');
  });

  it('names both sizes when the model is loaded with a different size than asked', () => {
    const [message] = fitWarnings({ ...loaded, contextLength: 32768 }, 4096);

    expect(message).toBe(
      'llama3.2:3b is loaded with room for 32768 tokens of conversation, but the gateway asked for 4096 (MODEL_CONTEXT_TOKENS). Another app may have loaded it with a different size, or Ollama limited it.',
    );
  });

  it('no longer blames the OpenAI-compatible API for a different size', () => {
    const [message] = fitWarnings({ ...loaded, contextLength: 2048 }, 4096);

    expect(message).not.toMatch(/OpenAI/i);
  });
});
