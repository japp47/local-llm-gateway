// api.send against a stubbed fetch: tells "refused before the start" from "broke after it".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

const frame = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function handlers() {
  return { onOpen: vi.fn(), onDelta: vi.fn(), onMeta: vi.fn(), onError: vi.fn() };
}

const send = (on: ReturnType<typeof handlers>, signal = new AbortController().signal) =>
  api.send('c1', 'Hi', { signal }, on);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api.send', () => {
  it('a refusal (503 JSON) rejects with the gateway words, without onOpen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 'ollama_unavailable',
              message: "Ollama isn't running.",
              hint: 'Start Ollama.',
            },
          },
          { status: 503 },
        ),
      ),
    );
    const on = handlers();

    const err = await send(on).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: 'ollama_unavailable', hint: 'Start Ollama.' });
    expect(on.onOpen).not.toHaveBeenCalled();
  });

  it('a full answer: onOpen once, then the text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            frame('start', {}) +
              frame('delta', { text: 'Hel' }) +
              frame('delta', { text: 'lo' }) +
              frame('done', { status: 'complete' }),
            { headers: { 'content-type': 'text/event-stream' } },
          ),
      ),
    );
    const on = handlers();

    await send(on);

    expect(on.onOpen).toHaveBeenCalledTimes(1);
    expect(on.onDelta.mock.calls.map(([t]) => t).join('')).toBe('Hello');
    expect(on.onError).not.toHaveBeenCalled();
  });

  // Today the broken read rejects with a raw TypeError, and the page calls it a refusal.
  it('a stream that breaks after the 200: onOpen first, then the "unreachable" ApiError', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame('delta', { text: 'Half' })));
      },
      pull(controller) {
        controller.error(new TypeError('network error'));
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body)),
    );
    const on = handlers();

    const err = await send(on).catch((e: unknown) => e);

    expect(on.onOpen).toHaveBeenCalledTimes(1);
    expect(on.onDelta).toHaveBeenCalledWith('Half');
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'unreachable', message: "The assistant isn't running." });
  });

  it('Stop while reading still rejects as an AbortError', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            init.signal!.addEventListener('abort', () =>
              c.error(new DOMException('aborted', 'AbortError')),
            );
          },
        });
        return new Response(body);
      }),
    );
    const on = handlers();

    const pending = send(on, controller.signal).catch((e: unknown) => e);
    await vi.waitFor(() => expect(on.onOpen).toHaveBeenCalled());
    controller.abort();

    expect(((await pending) as Error).name).toBe('AbortError');
  });
});
