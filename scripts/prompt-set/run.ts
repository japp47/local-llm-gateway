// Runs the fixed prompt set (prompts.json) through a real gateway and real Ollama, and records
// speed, memory and context numbers per answer. Used to compare a change against the code
// before it (roadmap 6a: "a fixed prompt set for regressions").
//
// It starts its own gateway from `dist/` with a throwaway data folder (your chats are never
// touched), so run `npm run build` first. Ollama must be running with the models in prompts.json.
//
//   npm run prompt-set -- --context 4096 --out before.json
//   npm run prompt-set -- compare before.json after.json
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { compare, summarize, type Summary, type TurnResult } from './stats.js';

// ---- Settings ------------------------------------------------------------------------------

const PROMPTS_FILE = new URL('./prompts.json', import.meta.url);
const GATEWAY_PORT = 3996;
const GATEWAY_URL = `http://127.0.0.1:${GATEWAY_PORT}`;
const OLLAMA_URL = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const DEFAULT_CONTEXT_TOKENS = 4096;
const TEMPERATURE = 0; // same answers run to run, so lengths and timings compare
const RATE_LIMIT_FOR_MEASURING = '1000'; // the default 20/minute would throttle the long chat
const STARTUP_TIMEOUT_MS = 30_000;
const ANSWER_TIMEOUT_MS = 180_000;
const POLL_INTERVAL_MS = 250;

interface Prompt {
  id: string;
  model: 'chat' | 'thinking';
  cold?: boolean;
  turns: string[];
}

interface PromptFile {
  models: Record<Prompt['model'], string>;
  prompts: Prompt[];
}

interface RunReport {
  label: string;
  askedWindow: number;
  ollamaVersion: string;
  startedAt: string;
  results: TurnResult[];
  summary: Summary;
}

// ---- Gateway -------------------------------------------------------------------------------

function startGateway(dataDir: string, contextTokens: number): ChildProcess {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: String(GATEWAY_PORT),
    MODEL_CONTEXT_TOKENS: String(contextTokens),
    RATE_LIMIT_MAX: RATE_LIMIT_FOR_MEASURING,
  };
  delete env.DATABASE_URL; // always single-user mode, whatever the shell has
  delete env.REDIS_URL;
  return spawn(process.execPath, ['dist/src/server.js'], { env, stdio: 'ignore' });
}

async function waitForGateway(): Promise<void> {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const up = await fetch(`${GATEWAY_URL}/healthz`, { signal: AbortSignal.timeout(2_000) }).then(
      (response) => response.ok,
      () => false,
    );
    if (up) return;
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error('The gateway did not start (did you run npm run build?)');
}

async function postJson(path: string, apiKey: string, body: unknown): Promise<Response> {
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`);
  return response;
}

// ---- Ollama --------------------------------------------------------------------------------

async function ollamaJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${OLLAMA_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  return (await response.json()) as T;
}

async function unloadModel(model: string): Promise<void> {
  await ollamaJson('/api/generate', { model, keep_alive: 0 });
  await sleep(1_000);
}

async function loadedModel(
  model: string,
): Promise<{ context: number | null; bytes: number | null }> {
  type Ps = { models: Array<{ name: string; size?: number; context_length?: number }> };
  const { models } = await ollamaJson<Ps>('/api/ps');
  const entry = models.find((loaded) => loaded.name === model);
  return { context: entry?.context_length ?? null, bytes: entry?.size ?? null };
}

// ---- One answer ----------------------------------------------------------------------------

type StreamEvents = Record<string, Record<string, unknown>>;

/** Reads the whole Server-Sent Events reply and keeps the last event of each name. */
function readEvents(stream: string): { events: StreamEvents; answer: string } {
  const events: StreamEvents = {};
  let answer = '';
  for (const block of stream.split('\n\n')) {
    const name = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (!name || !data) continue;
    const payload = JSON.parse(data) as Record<string, unknown>;
    if (name === 'delta') answer += String(payload.text ?? '');
    events[name] = payload;
  }
  return { events, answer };
}

async function askTurn(
  apiKey: string,
  conversationId: string,
  content: string,
): Promise<{ events: StreamEvents; answer: string }> {
  const response = await postJson(`/v1/conversations/${conversationId}/messages`, apiKey, {
    content,
    temperature: TEMPERATURE,
  });
  return readEvents(await response.text());
}

function toTurnResult(
  prompt: Prompt,
  turn: number,
  model: string,
  reply: { events: StreamEvents; answer: string },
  loaded: { context: number | null; bytes: number | null },
): TurnResult {
  const meta = reply.events.meta ?? {};
  const number = (key: string): number => Number(meta[key] ?? 0);
  return {
    promptId: prompt.id,
    turn,
    model,
    cold: Boolean(prompt.cold) && turn === 1,
    status: String(reply.events.done?.status ?? reply.events.error?.code ?? 'unknown'),
    ttftMs: typeof meta.ttftMs === 'number' ? meta.ttftMs : null,
    generationMs: number('generationMs'),
    promptTokens: number('promptTokens'),
    completionTokens: number('completionTokens'),
    usageSource: String(meta.usageSource ?? 'unknown'),
    contextUsed: number('contextUsed'),
    contextBudget: number('contextBudget'),
    contextWindow: typeof meta.contextWindow === 'number' ? meta.contextWindow : null,
    droppedMessages: number('droppedMessages'),
    loadedContext: loaded.context,
    loadedBytes: loaded.bytes,
    answerHasThinkTag: reply.answer.includes('<think>'),
  };
}

// ---- Commands ------------------------------------------------------------------------------

async function runPromptSet(label: string, contextTokens: number): Promise<RunReport> {
  const file = JSON.parse(readFileSync(PROMPTS_FILE, 'utf8')) as PromptFile;
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-prompt-set-'));
  const gateway = startGateway(dataDir, contextTokens);
  const results: TurnResult[] = [];

  try {
    await waitForGateway();
    const credentials = readFileSync(join(dataDir, 'local-credentials.json'), 'utf8');
    const { apiKey } = JSON.parse(credentials) as { apiKey: string };

    for (const prompt of file.prompts) {
      const model = file.models[prompt.model];
      if (prompt.cold) await unloadModel(model);
      const conversation = (await (
        await postJson('/v1/conversations', apiKey, { model, title: prompt.id })
      ).json()) as { id: string };

      for (const [index, content] of prompt.turns.entries()) {
        const reply = await askTurn(apiKey, conversation.id, content);
        const result = toTurnResult(prompt, index + 1, model, reply, await loadedModel(model));
        results.push(result);
        console.error(`• ${prompt.id} #${result.turn}: ${result.status}, ttft ${result.ttftMs} ms`);
      }
    }
  } finally {
    gateway.kill('SIGINT');
    await sleep(1_000);
    rmSync(dataDir, { recursive: true, force: true });
  }

  const { version } = await ollamaJson<{ version: string }>('/api/version');
  return {
    label,
    askedWindow: contextTokens,
    ollamaVersion: version,
    startedAt: new Date().toISOString(),
    results,
    summary: summarize(results, contextTokens),
  };
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function main(args: string[]): Promise<void> {
  if (args[0] === 'compare') {
    const [before, after] = args.slice(1).map((path) => {
      return JSON.parse(readFileSync(path, 'utf8')) as RunReport;
    });
    if (!before || !after) throw new Error('Usage: compare <before.json> <after.json>');
    console.log(JSON.stringify(compare(before.summary, after.summary), null, 2));
    return;
  }

  const contextTokens = Number(option(args, '--context') ?? DEFAULT_CONTEXT_TOKENS);
  const label = option(args, '--label') ?? `context ${contextTokens}`;
  const report = await runPromptSet(label, contextTokens);
  const out = option(args, '--out');
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`Prompt set failed: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
