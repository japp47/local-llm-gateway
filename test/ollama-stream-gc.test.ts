// Regression: Node's fetch (undici) cancels the body of a garbage-collected Response, and a
// cancelled body just ends, with no error. OllamaProvider used to keep only the body, so a
// garbage collection mid-answer cut the answer short and it was saved as complete.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OllamaProvider } from '../src/providers/ollama.js';

setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;

const delta = (text: string): string =>
  JSON.stringify({ message: { role: 'assistant', content: text }, done: false }) + '\n';
const FINAL_LINE =
  JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n';

describe('OllamaProvider keeps the response alive while streaming', () => {
  let server: Server;
  let url: string;
  beforeAll(async () => {
    server = createServer(async (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      for (let i = 0; i < 10; i++) {
        res.write(delta(`w${i} `));
        await new Promise((r) => setTimeout(r, 3));
      }
      res.end(FINAL_LINE);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('a garbage collection between opening and reading does not cut the answer', async () => {
    const provider = new OllamaProvider(url);
    for (let n = 0; n < 5; n++) {
      const stream = await provider.chat({
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }],
        contextWindow: 4096,
      });
      await new Promise((r) => setTimeout(r, 1));
      gc();
      await new Promise((r) => setTimeout(r, 1));
      gc();
      let text = '';
      for await (const ev of stream) if (ev.type === 'delta') text += ev.text;
      expect(text).toBe('w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 ');
    }
  });
});
