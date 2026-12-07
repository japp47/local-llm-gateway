import { describe, expect, it } from 'vitest';
import {
  receiptIcon,
  receiptLine,
  receiptRows,
  receiptText,
  tone,
  viewerFromLocation,
  type Receipt,
} from './receipt';

const base: Receipt = {
  where: 'this_computer',
  host: '127.0.0.1',
  provider: 'ollama',
  model: 'llama3.2:3b',
  modelDigest: 'sha256:a80c4f17acd55265feec403c7aef86be0c25983ab279d83f3bcd3abbcb5b8b72',
  sentMessages: 5,
  droppedMessages: 0,
  from: { kind: 'session', name: 'Android phone' },
  savedOn: 'this_computer',
  requestId: 'req_abc123',
  createdAt: '2026-11-27T10:00:00.000Z',
};
const onMac = viewerFromLocation('localhost');
const onPhone = viewerFromLocation('192.168.1.5');
const time = () => '27 Nov 2026, 15:30';

describe('privacy receipt text', () => {
  // Design 4.10: the emoji (lock, warning sign) left the words; a drawn icon shows where. A lock
  // suggested encryption, which the receipt does not check.
  it('one line: named from where the reader is, no emoji', () => {
    expect(receiptLine(base, onMac)).toBe('On this computer · llama3.2:3b');
    expect(receiptLine(base, onPhone)).toBe('On your computer · llama3.2:3b');
    expect(receiptLine({ ...base, savedOn: 'server' }, onPhone)).toBe(
      "On the assistant's server · llama3.2:3b",
    );
    expect(receiptLine({ ...base, where: 'your_network', host: 'gpu-box.local' }, onMac)).toBe(
      'On gpu-box.local (your network) · llama3.2:3b',
    );
    expect(
      receiptLine({ ...base, where: 'internet', host: 'ollama.com', model: 'gemma4:cloud' }, onMac),
    ).toBe('Sent to ollama.com · gemma4:cloud');
    expect(tone({ ...base, where: 'internet' })).toBe('internet');
  });

  it('icon: where it was answered', () => {
    expect(receiptIcon(base)).toBe('computer');
    expect(receiptIcon({ ...base, where: 'your_network' })).toBe('home');
    expect(receiptIcon({ ...base, where: 'internet' })).toBe('globe');
  });

  it('details: only what was recorded, in plain words', () => {
    expect(receiptRows(base, onMac, time)).toEqual([
      ['Answered', 'On this computer (Ollama at 127.0.0.1). Not sent over the internet.'],
      ['Model', 'llama3.2:3b (file a80c4f17acd5)'],
      [
        'Sent',
        'This question and 4 earlier messages from this chat. Nothing else: no other chats, no files.',
      ],
      ['Asked from', 'Android phone'],
      ['Saved', "In this computer's database."],
      ['When', '27 Nov 2026, 15:30'],
      ['Reference', 'req_abc123'],
    ]);
  });

  it('never claims "not sent over the internet" for the network or cloud', () => {
    const net = Object.fromEntries(
      receiptRows({ ...base, where: 'your_network', host: 'gpu-box.local' }, onMac, time),
    );
    expect(net.Answered).toBe('By Ollama on gpu-box.local, a computer on your own network.');
    const cloud = Object.fromEntries(
      receiptRows({ ...base, where: 'internet', host: 'ollama.com' }, onMac, time),
    );
    expect(cloud.Answered).toBe(
      "On Ollama's servers (ollama.com): the message was sent over the internet.",
    );
  });

  it('singular and plural, left-out messages, unnamed keys, unknown digest', () => {
    const rows = Object.fromEntries(
      receiptRows(
        {
          ...base,
          sentMessages: 2,
          droppedMessages: 1,
          from: { kind: 'key', name: null },
          modelDigest: null,
        },
        onPhone,
        time,
      ),
    );
    expect(rows.Sent).toBe(
      'This question and 1 earlier message from this chat. 1 older message was left out to fit. Nothing else: no other chats, no files.',
    );
    expect(rows['Asked from']).toBe('An API key (the llm command or an app)');
    expect(rows.Model).toBe('llama3.2:3b');
    expect(rows.Saved).toBe("In your computer's database.");
    expect(Object.fromEntries(receiptRows({ ...base, sentMessages: 1 }, onMac, time)).Sent).toMatch(
      /^This question only\./,
    );
  });

  it('copy text: a heading, every row, and who recorded it', () => {
    const text = receiptText(base, onMac, time);
    expect(text.split('\n')[0]).toBe('Privacy receipt');
    expect(text).toContain(
      'Answered: On this computer (Ollama at 127.0.0.1). Not sent over the internet.',
    );
    expect(text).toContain('Reference: req_abc123');
    expect(text.split('\n').at(-1)).toBe(
      'Recorded by the assistant (local-llm-gateway) when it answered.',
    );
  });
});
