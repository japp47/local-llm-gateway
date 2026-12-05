// The privacy receipt: where an answer was made, what was sent there, who asked.
// Every field is a fact the gateway checks itself (docs/specs/privacy-receipt.md). Nothing
// here claims anything about the rest of the computer's network traffic.
import { isIP } from 'node:net';

export type Where = 'this_computer' | 'your_network' | 'internet';

/**
 * Ollama cloud models run on ollama.com, proxied by the local Ollama. They are tagged
 * `:cloud` (e.g. `gemma4:cloud`) or end in `-cloud` (e.g. `gpt-oss:120b-cloud`), and Ollama
 * marks them with `remote_host` in /api/tags. Either sign counts.
 */
export function isCloudModel(name: string, remoteHost?: string | null): boolean {
  if (remoteHost) return true;
  const tag = name.includes(':') ? name.slice(name.lastIndexOf(':') + 1) : '';
  return tag === 'cloud' || tag.endsWith('-cloud') || name.endsWith('-cloud');
}

const PRIVATE_V4: Array<[number, number, number]> = [
  [10, 0, 8],
  [172, 16, 12],
  [192, 168, 16],
  [100, 64, 10], // Tailscale (CGNAT range)
  [169, 254, 16], // link-local
];

function inRange(ip: string, [a, b, bits]: [number, number, number]): boolean {
  const [x, y] = ip.split('.').map(Number);
  if (bits === 8) return x === a;
  const mask = (0xff << (16 - bits)) & 0xff; // the second octet's network bits
  return x === a && (y! & mask) === (b & mask);
}

/** Where an Ollama address is, from its host name alone (no DNS lookups). */
export function classifyHost(host: string): Exclude<Where, 'internet'> | 'internet' {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h === 'host.docker.internal' || h === '::1' || /^127\./.test(h))
    return 'this_computer';
  if (isIP(h) === 4) return PRIVATE_V4.some((r) => inRange(h, r)) ? 'your_network' : 'internet';
  if (isIP(h) === 6) return /^(fc|fd|fe80)/.test(h) ? 'your_network' : 'internet';
  if (
    h.endsWith('.local') ||
    h.endsWith('.ts.net') ||
    h.endsWith('.lan') ||
    h.endsWith('.home.arpa') ||
    !h.includes('.')
  ) {
    return 'your_network'; // mDNS, Tailscale, home router and single-label names
  }
  return 'internet';
}

/** Where a message to `model` through the Ollama at `ollamaUrl` is answered. */
export function classifyWhere(
  ollamaUrl: string,
  model: { name: string; remoteHost?: string | null },
): { where: Where; host: string } {
  if (isCloudModel(model.name, model.remoteHost)) {
    let host = 'ollama.com';
    try {
      if (model.remoteHost) host = new URL(model.remoteHost).hostname;
    } catch {
      // keep ollama.com
    }
    return { where: 'internet', host };
  }
  const host = new URL(ollamaUrl).hostname.replace(/^\[|\]$/g, '');
  return { where: classifyHost(host), host };
}

/** The receipt as the API returns it (in `meta` and on transcript messages). */
export interface ReceiptJson {
  where: Where;
  host: string;
  provider: string;
  model: string;
  modelDigest: string | null;
  sentMessages: number;
  droppedMessages: number;
  from: { kind: 'key' | 'session'; name: string | null };
  savedOn: 'this_computer' | 'server';
  requestId: string;
  createdAt: string;
}

/** A stored generation's receipt; null for answers from before receipts were recorded. */
export function receiptFromGeneration(
  g: {
    location: string | null;
    endpointHost: string | null;
    provider: string;
    model: string;
    modelDigest: string | null;
    sentMessages: number | null;
    droppedMessages: number | null;
    clientKind: string | null;
    clientName: string | null;
    requestId: string;
    createdAt: Date;
  },
  savedOn: 'this_computer' | 'server',
): ReceiptJson | null {
  if (!g.location || !g.endpointHost) return null;
  return {
    where: g.location as Where,
    host: g.endpointHost,
    provider: g.provider,
    model: g.model,
    modelDigest: g.modelDigest,
    sentMessages: g.sentMessages ?? 0,
    droppedMessages: g.droppedMessages ?? 0,
    from: { kind: g.clientKind === 'session' ? 'session' : 'key', name: g.clientName },
    savedOn,
    requestId: g.requestId,
    createdAt: g.createdAt.toISOString(),
  };
}
