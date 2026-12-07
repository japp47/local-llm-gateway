#!/usr/bin/env node
// T5 owner's look: a throwaway gateway (single-user, temp data folder) built from dist/, one real
// answer from Ollama with headings, a list and code, then headless Chrome screenshots of it in
// light and dark, desktop and 390px wide, with the receipt card open. Also counts characters per
// line in the answer's paragraphs. Needs `npm run build`, Ollama with llama3.2:3b, Google Chrome.
// Writes spikes/web-design-refresh/look/*.png and look/results.json.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3994;
const CHROME_DEBUG_PORT = 9335;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = `http://localhost:${GATEWAY_PORT}`;
const OUT = new URL('./look/', import.meta.url);
const PROMPT =
  'How do I make a good cup of tea? Answer in markdown with: a # heading, a ## subheading, ' +
  'one paragraph of at least five sentences, a bulleted list of four steps, and a short Python ' +
  'code block that prints the steps.';
const CASES = [
  { theme: 'light', width: 1280, height: 900, mobile: false },
  { theme: 'dark', width: 1280, height: 900, mobile: false },
  { theme: 'light', width: 390, height: 844, mobile: true },
  { theme: 'dark', width: 390, height: 844, mobile: true },
];

let onTimeout = async () => {};

async function waitFor(check, what, ms = 30_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await sleep(250);
  }
  await onTimeout().catch(() => {});
  throw new Error(`Timed out waiting for ${what}`);
}

async function connect() {
  let pages = [];
  await waitFor(async () => {
    pages = await (await fetch(`http://127.0.0.1:${CHROME_DEBUG_PORT}/json/list`)).json();
    return pages.some((page) => page.type === 'page');
  }, 'Chrome');
  const socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let nextId = 1;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result
      .value;
  return { send, evaluate, close: () => socket.close() };
}

// Characters on each full line (the last line of a block is not full) of the answer's text.
const MEASURE = `(() => {
  const blocks = [...document.querySelectorAll('.msg.assistant .body p, .msg.assistant .body li')];
  const full = [];
  for (const block of blocks) {
    const lines = new Map();
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      for (let i = 0; i < node.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect) continue;
        const top = Math.round(rect.top);
        lines.set(top, (lines.get(top) ?? 0) + 1);
      }
    }
    full.push(...[...lines.values()].slice(0, -1));
  }
  const column = document.querySelector('.msg.assistant .body')?.getBoundingClientRect().width;
  const avg = full.length ? full.reduce((a, b) => a + b, 0) / full.length : null;
  return { fullLines: full.length, average: avg && Math.round(avg * 10) / 10, min: Math.min(...full), max: Math.max(...full), columnPx: column };
})()`;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-look-'));
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: String(GATEWAY_PORT),
    LOG_LEVEL: 'warn',
    ALLOWED_MODELS: 'llama3.2:3b,qwen3:1.7b',
    DEFAULT_MODEL: 'llama3.2:3b',
    RATE_LIMIT_MAX: '1000', // eight page loads in a minute; the default 20 would refuse them
  };
  delete env.DATABASE_URL;
  delete env.REDIS_URL;
  const gateway = spawn(process.execPath, ['dist/src/server.js'], { env, stdio: 'ignore' });
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${CHROME_DEBUG_PORT}`,
      `--user-data-dir=${join(dataDir, 'chrome')}`,
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  try {
    await waitFor(async () => (await fetch(`${BASE}/healthz`)).ok, 'gateway');
    const { apiKey } = JSON.parse(readFileSync(join(dataDir, 'local-credentials.json'), 'utf8'));
    const auth = { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' };

    // One real answer, saved with its receipt.
    const conversation = await (
      await fetch(`${BASE}/v1/conversations`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    const stream = await fetch(`${BASE}/v1/conversations/${conversation.id}/messages`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ content: PROMPT }),
    });
    await stream.text();
    await fetch(`${BASE}/v1/conversations/${conversation.id}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ title: 'Making a good cup of tea' }),
    });

    const page = await connect();
    await page.send('Page.enable');
    onTimeout = async () => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(new URL('timeout.png', OUT), Buffer.from(data, 'base64'));
      console.error(await page.evaluate('document.body.innerText.slice(0, 500)'));
    };
    const { code } = await (
      await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    await page.send('Page.navigate', { url: `${BASE}/#code=${code}` });
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.conv')`)) === true,
      'sign-in',
    );

    const results = [];
    for (const testCase of CASES) {
      const name = `${testCase.theme}-${testCase.mobile ? '390' : 'desktop'}`;
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: testCase.width,
        height: testCase.height,
        deviceScaleFactor: 2,
        mobile: testCase.mobile,
      });
      const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('llm-gateway.theme', '${testCase.theme}')`,
      });
      await page.send('Page.navigate', { url: `${BASE}/` });
      await waitFor(
        async () => (await page.evaluate(`!!document.querySelector('.conv')`)) === true,
        'list',
      );
      await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      await page.evaluate(`document.querySelector('.conv').click()`);
      await waitFor(
        async () => (await page.evaluate(`!!document.querySelector('.receipt-line')`)) === true,
        'answer',
      );
      await page.evaluate(`document.fonts.ready.then(() => true)`);
      await sleep(400);
      const shot = async (suffix) => {
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(new URL(`${name}-${suffix}.png`, OUT), Buffer.from(data, 'base64'));
      };
      await page.evaluate(`document.querySelector('.messages').scrollTop = 0`);
      await sleep(200);
      await shot('top');
      await page.evaluate(`document.querySelector('.receipt-line').click()`);
      await sleep(200);
      await page.evaluate(`document.querySelector('.messages').scrollTop = 1e6`);
      await sleep(200);
      await shot('end');
      results.push({ case: name, measure: await page.evaluate(MEASURE) });
    }
    const answer = await (
      await fetch(`${BASE}/v1/conversations/${conversation.id}`, { headers: auth })
    ).json();
    const report = { results, answer: answer.messages?.at(-1)?.content ?? null };
    writeFileSync(new URL('results.json', OUT), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(results, null, 2));
    page.close();
  } finally {
    chrome.kill();
    gateway.kill('SIGINT');
    await sleep(500);
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
