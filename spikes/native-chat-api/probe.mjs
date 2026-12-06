#!/usr/bin/env node
// Spike for native-chat-api (plan task T1): how does Ollama's native /api/chat behave,
// compared with the OpenAI-compatible path the gateway uses today?
//
// It answers the plan's questions S1-S6 against real Ollama, prints a JSON report, and saves
// raw replies as test fixtures. The owner's own `ollama serve` (port 11434) is only sent
// ordinary requests; anything that restarts or kills Ollama runs on a second, private
// instance on port 11435, started and stopped here.
//
// Usage: node spikes/native-chat-api/probe.mjs > spikes/native-chat-api/results.json
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// ---- Settings ------------------------------------------------------------------------------

const MAIN_OLLAMA = 'http://127.0.0.1:11434';
const PRIVATE_PORT = 11435;
const PRIVATE_OLLAMA = `http://127.0.0.1:${PRIVATE_PORT}`;

const CHAT_MODEL = 'llama3.2:3b';
const THINKING_MODEL = 'qwen3:1.7b';
const MISSING_MODEL = 'not-pulled-anywhere:1b';

const FIXTURES = 'test/fixtures/ollama-native';
const REQUEST_TIMEOUT_MS = 180_000;
const STARTUP_TIMEOUT_MS = 20_000;

const SHORT_PROMPT = [{ role: 'user', content: 'Say hello in five words.' }];
const LONG_PROMPT = [{ role: 'user', content: 'Count from 1 to 400, one number per line.' }];
const MATH_PROMPT = [{ role: 'user', content: 'What is 17 * 23? Answer with the number.' }];

// ---- HTTP helpers --------------------------------------------------------------------------

async function getJson(base, path) {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
  return response.json();
}

/** Posts a request and reads the whole reply as text, timing headers and the first line. */
async function postStream(base, path, body) {
  const started = performance.now();
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const headersMs = performance.now() - started;

  let raw = '';
  let firstLineMs = null;
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    raw += decoder.decode(chunk, { stream: true });
    if (firstLineMs === null && raw.includes('\n')) firstLineMs = performance.now() - started;
  }
  return {
    status: response.status,
    contentType: response.headers.get('content-type'),
    headersMs: Math.round(headersMs),
    firstLineMs: firstLineMs === null ? null : Math.round(firstLineMs),
    totalMs: Math.round(performance.now() - started),
    raw,
  };
}

function nativeChat(base, model, messages, options) {
  const body = { model, messages, stream: true };
  if (options) body.options = options;
  return postStream(base, '/api/chat', body);
}

/** The request the gateway sends today (src/providers/ollama.ts before this feature). */
function openAiChat(base, model, messages) {
  return postStream(base, '/v1/chat/completions', {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
  });
}

async function unload(base, model) {
  await fetch(`${base}/api/generate`, {
    method: 'POST',
    body: JSON.stringify({ model, keep_alive: 0 }),
    signal: AbortSignal.timeout(30_000),
  });
  await sleep(1_000);
}

async function loadedContext(base, model) {
  const { models } = await getJson(base, '/api/ps');
  const entry = models.find((m) => m.name === model || m.model === model);
  return entry ? { contextLength: entry.context_length ?? null, size: entry.size } : null;
}

// ---- Reading replies -----------------------------------------------------------------------

const ndjsonLines = (raw) =>
  raw
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

function summarizeNative(raw) {
  const lines = ndjsonLines(raw);
  const last = lines.at(-1) ?? {};
  return {
    lines: lines.length,
    content: lines.map((l) => l.message?.content ?? '').join(''),
    thinking: lines.map((l) => l.message?.thinking ?? '').join(''),
    endedWithDone: last.done === true,
    doneReason: last.done_reason ?? null,
    promptEvalCount: last.prompt_eval_count ?? null,
    evalCount: last.eval_count ?? null,
    loadDurationMs: last.load_duration ? Math.round(last.load_duration / 1e6) : null,
    errorLine: lines.find((l) => l.error)?.error ?? null,
  };
}

function summarizeOpenAi(raw) {
  const events = raw
    .split('\n')
    .filter((line) => line.startsWith('data:') && !line.includes('[DONE]'))
    .map((line) => JSON.parse(line.slice(5)));
  const deltas = events.map((e) => e.choices?.[0]?.delta ?? {});
  return {
    content: deltas.map((d) => d.content ?? '').join(''),
    reasoning: deltas.map((d) => d.reasoning ?? d.reasoning_content ?? '').join(''),
    promptTokens: events.find((e) => e.usage)?.usage?.prompt_tokens ?? null,
  };
}

function saveFixture(name, text) {
  mkdirSync(FIXTURES, { recursive: true });
  writeFileSync(join(FIXTURES, name), text);
}

// ---- The questions -------------------------------------------------------------------------

async function s4HeaderTiming() {
  await unload(MAIN_OLLAMA, CHAT_MODEL);
  const cold = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 4096 });
  saveFixture('chat-stream.ndjson', cold.raw);
  return {
    question: 'S4: are /api/chat headers sent only after the model is loaded?',
    status: cold.status,
    contentType: cold.contentType,
    headersMs: cold.headersMs,
    firstLineMs: cold.firstLineMs,
    loadDurationMs: summarizeNative(cold.raw).loadDurationMs,
  };
}

async function s6AndS1ContextAndReload() {
  const at4096 = await loadedContext(MAIN_OLLAMA, CHAT_MODEL);

  const ask8192 = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 8192 });
  const at8192 = await loadedContext(MAIN_OLLAMA, CHAT_MODEL);
  const again8192 = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 8192 });

  const openAiNoSize = await openAiChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT);
  const afterOpenAi = await loadedContext(MAIN_OLLAMA, CHAT_MODEL);

  const back4096 = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 4096 });
  const after4096 = await loadedContext(MAIN_OLLAMA, CHAT_MODEL);

  return {
    question: 'S6: what does /api/ps report? S1: does a different num_ctx reload the model?',
    loadedAfterAsking4096: at4096,
    switchTo8192: { loadDurationMs: summarizeNative(ask8192.raw).loadDurationMs, ps: at8192 },
    repeat8192: { loadDurationMs: summarizeNative(again8192.raw).loadDurationMs },
    openAiWithNoSizeAfter8192: { headersMs: openAiNoSize.headersMs, ps: afterOpenAi },
    backTo4096: { loadDurationMs: summarizeNative(back4096.raw).loadDurationMs, ps: after4096 },
  };
}

async function s5Usage() {
  const firstTurn = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 4096 });
  const reply = summarizeNative(firstTurn.raw).content;
  const secondTurn = [
    ...SHORT_PROMPT,
    { role: 'assistant', content: reply },
    { role: 'user', content: 'Now say goodbye in five words.' },
  ];
  const native = await nativeChat(MAIN_OLLAMA, CHAT_MODEL, secondTurn, { num_ctx: 4096 });
  const openAi = await openAiChat(MAIN_OLLAMA, CHAT_MODEL, secondTurn);
  return {
    question: 'S5: on a warm second turn, does prompt_eval_count cover the whole prompt?',
    firstTurnPromptEvalCount: summarizeNative(firstTurn.raw).promptEvalCount,
    secondTurnNativePromptEvalCount: summarizeNative(native.raw).promptEvalCount,
    secondTurnOpenAiPromptTokens: summarizeOpenAi(openAi.raw).promptTokens,
  };
}

async function s2Thinking() {
  const openAi = await openAiChat(MAIN_OLLAMA, THINKING_MODEL, MATH_PROMPT);
  saveFixture('openai-thinking.sse', openAi.raw);
  const native = await nativeChat(MAIN_OLLAMA, THINKING_MODEL, MATH_PROMPT, { num_ctx: 4096 });
  saveFixture('chat-thinking.ndjson', native.raw);
  await unload(MAIN_OLLAMA, THINKING_MODEL);

  const today = summarizeOpenAi(openAi.raw);
  const tomorrow = summarizeNative(native.raw);
  return {
    question: 'S2: where does a thinking model put its reasoning, today vs native?',
    openAi: {
      contentHasThinkTag: today.content.includes('<think>'),
      contentStart: today.content.slice(0, 120),
      separateReasoningChars: today.reasoning.length,
    },
    native: {
      contentHasThinkTag: tomorrow.content.includes('<think>'),
      contentStart: tomorrow.content.slice(0, 120),
      thinkingChars: tomorrow.thinking.length,
    },
  };
}

async function s3MissingModel() {
  const native = await nativeChat(MAIN_OLLAMA, MISSING_MODEL, SHORT_PROMPT, { num_ctx: 4096 });
  saveFixture('error-missing.json', native.raw);
  const openAi = await openAiChat(MAIN_OLLAMA, MISSING_MODEL, SHORT_PROMPT);
  return {
    question: 'S3a: what does a missing model look like?',
    native: { status: native.status, body: native.raw.trim() },
    openAi: { status: openAi.status, body: openAi.raw.trim() },
  };
}

// ---- The private Ollama instance (for restarts and kills) ----------------------------------

async function withPrivateOllama(environment, run) {
  const server = spawn('ollama', ['serve'], {
    env: { ...process.env, ...environment, OLLAMA_HOST: `127.0.0.1:${PRIVATE_PORT}` },
    stdio: 'ignore',
  });
  try {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const up = await fetch(`${PRIVATE_OLLAMA}/api/version`).then(
        (r) => r.ok,
        () => false,
      );
      if (up) return await run(server.pid);
      await sleep(250);
    }
    throw new Error('The private Ollama did not start');
  } finally {
    server.kill('SIGTERM');
    await sleep(1_500);
  }
}

/** Ollama's runner for a loaded model is a child process of the server. */
function runnerPids(serverPid) {
  try {
    return execFileSync('pgrep', ['-P', String(serverPid)], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function s6OllamaSettingLoses() {
  return withPrivateOllama({ OLLAMA_CONTEXT_LENGTH: '2048' }, async () => {
    await nativeChat(PRIVATE_OLLAMA, CHAT_MODEL, SHORT_PROMPT);
    const noSize = await loadedContext(PRIVATE_OLLAMA, CHAT_MODEL);
    await nativeChat(PRIVATE_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 4096 });
    const asked4096 = await loadedContext(PRIVATE_OLLAMA, CHAT_MODEL);
    return {
      question: "S6b: with OLLAMA_CONTEXT_LENGTH=2048, does the request's num_ctx win?",
      withoutNumCtx: noSize,
      withNumCtx4096: asked4096,
    };
  });
}

async function s3RunnerKilledMidAnswer() {
  return withPrivateOllama({}, async (serverPid) => {
    await nativeChat(PRIVATE_OLLAMA, CHAT_MODEL, SHORT_PROMPT, { num_ctx: 4096 }); // load it

    const response = await fetch(`${PRIVATE_OLLAMA}/api/chat`, {
      method: 'POST',
      body: JSON.stringify({
        model: CHAT_MODEL,
        messages: LONG_PROMPT,
        stream: true,
        options: { num_ctx: 4096 },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    let raw = '';
    let killed = false;
    let streamError = null;
    const decoder = new TextDecoder();
    try {
      for await (const chunk of response.body) {
        raw += decoder.decode(chunk, { stream: true });
        if (!killed && raw.split('\n').length > 20) {
          for (const pid of runnerPids(serverPid)) process.kill(Number(pid), 'SIGKILL');
          killed = true;
        }
      }
    } catch (error) {
      streamError = `${error.name}: ${error.cause?.code ?? error.message}`;
    }
    saveFixture('chat-runner-killed.ndjson', raw);
    const lines = raw.split('\n').filter((l) => l.trim());
    return {
      question: 'S3b: what does the native stream do when the runner dies mid-answer?',
      killedRunner: killed,
      linesReceived: lines.length,
      lastLine: lines.at(-1) ?? null,
      streamError,
    };
  });
}

// ---- Main ----------------------------------------------------------------------------------

async function main() {
  const report = { ollamaVersion: (await getJson(MAIN_OLLAMA, '/api/version')).version };
  const steps = [
    ['s4', s4HeaderTiming],
    ['s6s1', s6AndS1ContextAndReload],
    ['s5', s5Usage],
    ['s2', s2Thinking],
    ['s3a', s3MissingModel],
    ['s6b', s6OllamaSettingLoses],
    ['s3b', s3RunnerKilledMidAnswer],
  ];
  for (const [name, step] of steps) {
    console.error(`• ${name}`);
    try {
      report[name] = await step();
    } catch (error) {
      report[name] = { failed: error.message };
    }
  }
  await unload(MAIN_OLLAMA, CHAT_MODEL);
  console.log(JSON.stringify(report, null, 2));
}

main();
