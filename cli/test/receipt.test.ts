import { describe, expect, it } from 'vitest';
import type { Receipt } from '../src/api.js';
import { consumeStream } from '../src/api/stream.js';
import { formatReceiptLine, makeColors } from '../src/format.js';

const plain = makeColors(false);
const receipt: Receipt = {
  where: 'this_computer',
  host: '127.0.0.1',
  provider: 'ollama',
  model: 'llama3.2:3b',
  modelDigest: 'sha256:abc',
  sentMessages: 5,
  droppedMessages: 0,
  from: { kind: 'key', name: null },
  savedOn: 'this_computer',
  requestId: 'req_1',
  createdAt: '2026-11-27T10:00:00.000Z',
};
const meta = {
  type: 'meta',
  provider: 'ollama',
  model: 'llama3.2:3b',
  promptTokens: 1,
  completionTokens: 1,
  usageSource: 'provider',
  queueWaitMs: 0,
  ttftMs: 1,
  generationMs: 1,
  totalMs: 1,
  contextUsed: 1,
  contextBudget: 10,
  droppedMessages: 0,
};
const sse = (m: object) =>
  new Response(
    `event: delta\ndata: {"type":"delta","text":"Hi"}\n\nevent: meta\ndata: ${JSON.stringify(m)}\n\nevent: done\ndata: {"type":"done","assistantMessageId":null,"status":"complete"}\n\n`,
  );

describe('privacy receipt in the CLI', () => {
  it('one line after the answer, named from where the CLI runs', () => {
    expect(formatReceiptLine(receipt, true, plain)).toBe(
      '🔒 on this computer, not sent over the internet · llama3.2:3b · 5 messages sent',
    );
    expect(formatReceiptLine(receipt, false, plain)).toBe(
      "🔒 on the assistant's computer, not sent over the internet · llama3.2:3b · 5 messages sent",
    );
    expect(
      formatReceiptLine({ ...receipt, savedOn: 'server', sentMessages: 1 }, false, plain),
    ).toBe(
      "🔒 on the assistant's server, not sent over the internet · llama3.2:3b · 1 message sent",
    );
    expect(
      formatReceiptLine({ ...receipt, where: 'your_network', host: 'gpu-box.local' }, true, plain),
    ).toBe('🔒 on gpu-box.local (your network) · llama3.2:3b · 5 messages sent');
    expect(
      formatReceiptLine(
        { ...receipt, where: 'internet', host: 'ollama.com', model: 'gemma4:cloud' },
        true,
        plain,
      ),
    ).toBe('⚠ sent to ollama.com over the internet · gemma4:cloud · 5 messages sent');
  });

  it('reads the receipt from meta; an older gateway without one still works', async () => {
    const withReceipt = await consumeStream(sse({ ...meta, receipt }), {});
    expect(withReceipt.meta?.receipt).toEqual(receipt);
    const older = await consumeStream(sse(meta), {});
    expect(older.meta?.receipt).toBeNull();
    expect(older.text).toBe('Hi');
    const odd = await consumeStream(sse({ ...meta, receipt: { where: 'mars' } }), {});
    expect(odd.meta?.receipt).toBeNull(); // never fail an answer over its receipt
  });
});
