// Plain-language text for the privacy receipt (docs/specs/privacy-receipt.md). Pure, so it
// is unit-tested. Says only what the gateway recorded: never "nothing left the computer" in
// general, only where this message went.
import type { Message } from './types';

export type Receipt = NonNullable<Message['receipt']>;

/** Who is reading: the page on the computer itself, or a phone or another browser. */
export interface Viewer {
  local: boolean;
}

export const viewerFromLocation = (hostname: string): Viewer => ({
  local: ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname),
});

/** The computer running the assistant, named from the reader's point of view. */
function box(r: Receipt, v: Viewer): string {
  if (r.savedOn === 'server') return "the assistant's server";
  return v.local ? 'this computer' : 'your computer';
}

export type Tone = 'private' | 'network' | 'internet';

export function tone(r: Receipt): Tone {
  return r.where === 'this_computer'
    ? 'private'
    : r.where === 'your_network'
      ? 'network'
      : 'internet';
}

const cloudName = (host: string) =>
  host === 'ollama.com' ? "Ollama's servers (ollama.com)" : host;

/** The drawn icon before the line: where it was answered, not how safe (design 4.10). */
export type ReceiptIcon = 'computer' | 'home' | 'globe';

export function receiptIcon(r: Receipt): ReceiptIcon {
  const t = tone(r);
  return t === 'private' ? 'computer' : t === 'network' ? 'home' : 'globe';
}

/**
 * The one line under an answer. No emoji: the icon is drawn next to it, and a lock would
 * suggest encryption, which the receipt does not check.
 */
export function receiptLine(r: Receipt, v: Viewer): string {
  if (r.where === 'this_computer') return `On ${box(r, v)} · ${r.model}`;
  if (r.where === 'your_network') return `On ${r.host} (your network) · ${r.model}`;
  return `Sent to ${r.host} · ${r.model}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The details, as label/value rows. */
export function receiptRows(
  r: Receipt,
  v: Viewer,
  formatTime: (iso: string) => string = (iso) => new Date(iso).toLocaleString(),
): Array<[string, string]> {
  const answered =
    r.where === 'this_computer'
      ? `On ${box(r, v)} (Ollama at ${r.host}). Not sent over the internet.`
      : r.where === 'your_network'
        ? `By Ollama on ${r.host}, a computer on your own network.`
        : `On ${cloudName(r.host)}: the message was sent over the internet.`;
  const earlier = r.sentMessages - 1;
  const sent = [
    earlier > 0
      ? `This question and ${plural(earlier, 'earlier message', 'earlier messages')} from this chat.`
      : 'This question only.',
    r.droppedMessages > 0
      ? `${plural(r.droppedMessages, 'older message was', 'older messages were')} left out to fit.`
      : '',
    'Nothing else: no other chats, no files.',
  ]
    .filter(Boolean)
    .join(' ');
  const from =
    r.from.kind === 'session'
      ? (r.from.name ?? 'A browser')
      : r.from.name
        ? `API key "${r.from.name}"`
        : 'An API key (the llm command or an app)';
  const saved =
    r.savedOn === 'server'
      ? "On the assistant's server."
      : v.local
        ? "In this computer's database."
        : "In your computer's database.";
  return [
    ['Answered', answered],
    [
      'Model',
      r.modelDigest
        ? `${r.model} (file ${r.modelDigest.replace(/^sha256:/, '').slice(0, 12)})`
        : r.model,
    ],
    ['Sent', sent],
    ['Asked from', from],
    ['Saved', saved],
    ['When', formatTime(r.createdAt)],
    ['Reference', r.requestId],
  ];
}

/** Plain text for Copy receipt: for an email or a client's file. */
export function receiptText(r: Receipt, v: Viewer, formatTime?: (iso: string) => string): string {
  return [
    'Privacy receipt',
    ...receiptRows(r, v, formatTime).map(([k, val]) => `${k}: ${val}`),
    'Recorded by the assistant (local-llm-gateway) when it answered.',
  ].join('\n');
}
