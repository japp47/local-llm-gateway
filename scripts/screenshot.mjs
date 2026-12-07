#!/usr/bin/env node
// Takes the README screenshot: a real answer with its privacy receipt opened.
//
// It starts its own gateway in a throwaway data folder (your chats are never touched or shown),
// asks one question through the API, signs a headless Chrome into the page with a one-time
// code, opens the conversation and the receipt, and saves a PNG.
//
// Needs: `npm run build`, Ollama running with SCREENSHOT_MODEL pulled, Google Chrome.
// Usage: node scripts/screenshot.mjs        (writes docs/images/receipt.png)
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// ---- Settings ------------------------------------------------------------------------------

const MODEL = process.env.SCREENSHOT_MODEL ?? 'llama3.2:3b';
const QUESTION =
  'Write a short, warm thank-you note to a colleague who covered my shift on Friday.';
const TITLE = 'Thank-you note';
const OUTPUT = 'docs/images/receipt.png';

const GATEWAY_PORT = 3995;
const CHROME_DEBUG_PORT = 9333;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEWPORT = { width: 1180, height: 960, deviceScaleFactor: 2, mobile: false };

const STARTUP_TIMEOUT_MS = 30_000;
const ANSWER_TIMEOUT_MS = 180_000;
const PAGE_TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 250;
const POLL_REQUEST_TIMEOUT_MS = 2_000; // one readiness check; waitFor retries until its deadline

// ---- Small helpers -------------------------------------------------------------------------

const gatewayUrl = `http://localhost:${GATEWAY_PORT}`;

function log(message) {
  console.log(`• ${message}`);
}

async function waitFor(what, check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function api(path, apiKey, body) {
  const response = await fetch(`${gatewayUrl}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`);
  return response;
}

// ---- Gateway -------------------------------------------------------------------------------

function startGateway(dataDir) {
  const env = { ...process.env, DATA_DIR: dataDir, PORT: String(GATEWAY_PORT) };
  delete env.DATABASE_URL; // always single-user mode, whatever the shell has
  delete env.REDIS_URL;
  const gateway = spawn(process.execPath, ['dist/src/server.js'], { env, stdio: 'ignore' });
  return gateway;
}

async function askOneQuestion(apiKey) {
  const conversation = await (
    await api('/v1/conversations', apiKey, { model: MODEL, title: TITLE })
  ).json();
  const reply = await api(`/v1/conversations/${conversation.id}/messages`, apiKey, {
    content: QUESTION,
  });
  const stream = await reply.text(); // Server-Sent Events; read to the end
  if (!stream.includes('event: done')) throw new Error(`The answer did not finish:\n${stream}`);
}

async function oneTimeSignInLink(apiKey) {
  const { code } = await (await api('/v1/web/codes', apiKey, { purpose: 'open' })).json();
  return `${gatewayUrl}/#code=${code}`;
}

// ---- Chrome, through the DevTools Protocol (no extra packages) -----------------------------

function startChrome(profileDir) {
  return spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${CHROME_DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      '--hide-scrollbars',
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
}

async function connectToPage() {
  let pages = [];
  await waitFor(
    'Chrome',
    async () => {
      pages = await (
        await fetch(`http://127.0.0.1:${CHROME_DEBUG_PORT}/json/list`, {
          signal: AbortSignal.timeout(POLL_REQUEST_TIMEOUT_MS),
        })
      ).json();
      return pages.some((page) => page.type === 'page');
    },
    STARTUP_TIMEOUT_MS,
  );
  const page = pages.find((p) => p.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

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
    (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const waitForSelector = (selector) =>
    waitFor(
      `"${selector}" on the page`,
      async () => evaluate(`!!document.querySelector(${JSON.stringify(selector)})`),
      PAGE_TIMEOUT_MS,
    );
  const click = (selector) =>
    evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);

  return { send, waitForSelector, click, close: () => socket.close() };
}

// ---- Main ----------------------------------------------------------------------------------

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'llmgw-screenshot-'));
  const dataDir = join(workDir, 'data');
  let gateway;
  let chrome;
  let page;

  try {
    log(`Starting a gateway with a throwaway data folder on port ${GATEWAY_PORT}`);
    gateway = startGateway(dataDir);
    await waitFor(
      'the gateway',
      async () =>
        (
          await fetch(`${gatewayUrl}/healthz`, {
            signal: AbortSignal.timeout(POLL_REQUEST_TIMEOUT_MS),
          })
        ).ok,
      STARTUP_TIMEOUT_MS,
    );

    const { apiKey } = JSON.parse(readFileSync(join(dataDir, 'local-credentials.json'), 'utf8'));

    log(`Asking ${MODEL} one question (a cold model can take a while to load)`);
    await askOneQuestion(apiKey);

    log('Opening the page in headless Chrome');
    chrome = startChrome(join(workDir, 'chrome'));
    page = await connectToPage();
    await page.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    // The light theme, whatever this computer uses: the page follows the device by default.
    await page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'light' }],
    });
    await page.send('Page.navigate', { url: await oneTimeSignInLink(apiKey) });

    await page.waitForSelector('.conv');
    await page.click('.conv');
    await page.waitForSelector('.receipt-line');
    await page.click('.receipt-line');
    await page.waitForSelector('.receipt-details');
    await page.send('Runtime.evaluate', {
      expression: 'document.fonts.ready.then(() => true)', // the bundled fonts, not a fallback
      awaitPromise: true,
    });
    // The whole receipt card in view, down to "Saved" (the README's alt text names it).
    await page.send('Runtime.evaluate', {
      expression: "document.querySelector('.messages').scrollTop = 1e6",
    });
    await sleep(500); // let the layout settle

    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    mkdirSync(dirname(OUTPUT), { recursive: true });
    writeFileSync(OUTPUT, Buffer.from(data, 'base64'));
    log(`Saved ${OUTPUT}`);
  } finally {
    page?.close();
    chrome?.kill();
    gateway?.kill('SIGINT');
    await sleep(500);
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Screenshot failed: ${error.message}`);
  process.exitCode = 1;
});
