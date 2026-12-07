#!/usr/bin/env node
// T10 browser check: scrolling and "Jump to latest" (design 4.9) on the real page, in headless
// Chrome over the DevTools protocol, against a throwaway gateway built from dist/. Needs
// `npm run build`, Ollama with llama3.2:3b, Google Chrome. Writes look/scroll-pill.png.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3997;
const CHROME_DEBUG_PORT = 9338;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = `http://localhost:${GATEWAY_PORT}`;
const OUT = new URL('./look/', import.meta.url);
const LONG = 'Write a 400-word story about a lighthouse keeper. Plain paragraphs only.';

async function waitFor(check, what, ms = 60_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await sleep(100);
  }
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

function startGateway(dataDir) {
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: String(GATEWAY_PORT),
    LOG_LEVEL: 'warn',
    ALLOWED_MODELS: 'llama3.2:3b',
    DEFAULT_MODEL: 'llama3.2:3b',
    RATE_LIMIT_MAX: '1000',
  };
  delete env.DATABASE_URL;
  delete env.REDIS_URL;
  return spawn(process.execPath, ['dist/src/server.js'], { env, stdio: 'ignore' });
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-scroll-'));
  const gateway = startGateway(dataDir);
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

    // A conversation longer than the window: two long answers.
    const conversation = await (
      await fetch(`${BASE}/v1/conversations`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    for (let i = 0; i < 2; i++) {
      const res = await fetch(`${BASE}/v1/conversations/${conversation.id}/messages`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ content: LONG }),
      });
      await res.text();
    }

    const page = await connect();
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 700,
      deviceScaleFactor: 2,
      mobile: false,
    });
    const { code } = await (
      await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    await page.send('Page.navigate', { url: `${BASE}/#code=${code}` });
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.conv')`)) === true,
      'list',
    );
    await page.evaluate(`document.querySelector('.conv').click()`);
    await waitFor(
      async () => (await page.evaluate(`document.querySelectorAll('.msg').length`)) >= 4,
      'messages',
    );
    await sleep(300);

    const dist = () =>
      page.evaluate(
        `(() => { const l = document.querySelector('.messages'); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); })()`,
      );
    const top = () => page.evaluate(`Math.round(document.querySelector('.messages').scrollTop)`);
    const pill = () => page.evaluate(`!!document.querySelector('button.jump')`);
    const scrollTo = async (y) => {
      await page.evaluate(`document.querySelector('.messages').scrollTop = ${y}`);
      await sleep(150);
    };

    check('A opening a conversation starts at its end', (await dist()) <= 64, await dist());
    check('A2 no pill at the end', !(await pill()));

    await scrollTo(0);
    check('B pill shows when scrolled up', await pill());
    await page
      .evaluate(
        `(() => {
      const b = document.querySelector('button.jump').getBoundingClientRect();
      const c = document.querySelector('.composer-box').getBoundingClientRect();
      return b.bottom <= c.top;
    })()`,
      )
      .then((ok) => check('B2 pill does not cover the composer', ok));
    await page
      .send('Page.captureScreenshot', { format: 'png' })
      .then(({ data }) =>
        writeFileSync(new URL('scroll-pill.png', OUT), Buffer.from(data, 'base64')),
      );
    check(
      'B3 pill comes just before the composer in Tab order',
      await page.evaluate(
        `document.querySelector('.jump-wrap').nextElementSibling.classList.contains('composer')`,
      ),
    );

    // Sending while scrolled up goes to the end.
    await page.evaluate(`document.querySelector('textarea').focus()`);
    await page.send('Input.insertText', { text: LONG });
    await page.evaluate(`document.querySelector('button.send-button').click()`);
    await waitFor(
      async () =>
        (await page.evaluate(`document.querySelector('.status-line')?.textContent`)) === 'Writing…',
      'Writing…',
      120_000,
    );
    await sleep(400);
    check('C sending goes to the end, even when scrolled up', (await dist()) <= 64, await dist());

    // Reading above while the answer grows: stays put.
    const reading = Math.max(0, (await top()) - 600);
    await scrollTo(reading);
    await sleep(2_000);
    check(
      'D text arriving does not move a reader who scrolled up',
      Math.abs((await top()) - reading) <= 1,
      `${reading} -> ${await top()}`,
    );
    check('D2 pill shows while reading above', await pill());

    // Jump to latest (smooth), focus on the list.
    await page.evaluate(`document.querySelector('button.jump').click()`);
    check(
      'E focus moves to the list labelled "Conversation"',
      await page.evaluate(`document.activeElement?.getAttribute('aria-label') === 'Conversation'`),
    );
    await sleep(1_200);
    check('E2 at the end after the jump', (await dist()) <= 64, await dist());
    check('E3 pill gone', !(await pill()));
    // Following again while at the end.
    await sleep(1_500);
    check('E4 at the end, new text is followed', (await dist()) <= 64, await dist());

    // Reduce motion: instant.
    await page.evaluate(`document.querySelector('button.send-button.stop')?.click()`);
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.status-line')`)) === false,
      'end of answer',
    );
    await sleep(2_500);
    await page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await scrollTo(0);
    await page.evaluate(`document.querySelector('button.jump').click()`);
    check('F under Reduce motion the jump is instant', (await dist()) <= 64, await dist());
    page.close();
  } finally {
    chrome.kill();
    gateway.kill('SIGINT');
    await sleep(500);
    rmSync(dataDir, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
