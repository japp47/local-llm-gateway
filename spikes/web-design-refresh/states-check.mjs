#!/usr/bin/env node
// T12 browser check: the remaining states and words (signed-out page, list loading / empty /
// failed, Load more busy, Opening…, empty chat, placeholder and hint, backup hint, Devices
// "Loading…"). Slow and failing states are made real by holding or failing requests with the
// DevTools Fetch domain. Throwaway gateway built from dist/; needs `npm run build`, Chrome.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3999;
const CHROME_DEBUG_PORT = 9340;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = `http://localhost:${GATEWAY_PORT}`;
const OUT = new URL('./look/', import.meta.url);
const LONG = 'Write a 600-word story about a lighthouse keeper. Plain paragraphs only.';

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
  const listeners = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method) listeners.get(message.method)?.(message.params);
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
  const on = (method, handler) => listeners.set(method, handler);
  return { send, evaluate, on, close: () => socket.close() };
}

function startGateway(dataDir) {
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: String(GATEWAY_PORT),
    LOG_LEVEL: 'warn',
    ALLOWED_MODELS: 'llama3.2:3b,not-installed:1b',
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
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-states-'));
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
    const page = await connect();
    await page.send('Page.enable');
    const size = (width, height, mobile) =>
      page.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 2,
        mobile,
      });
    const text = (sel) =>
      page.evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
    const shot = async (name) => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(new URL(`states-${name}.png`, OUT), Buffer.from(data, 'base64'));
    };
    // Requests matching `match` are held until release() (or failed when fail is true).
    let hold = null;
    page.on('Fetch.requestPaused', async ({ requestId, request }) => {
      if (hold && hold.match(request.url)) {
        hold.waiting.push(requestId);
        if (hold.fail)
          await page.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' });
        return;
      }
      await page.send('Fetch.continueRequest', { requestId });
    });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: `${BASE}/*` }] });
    const holdRequests = (match, fail = false) => (hold = { match, fail, waiting: [] });
    const release = async () => {
      const ids = hold?.waiting ?? [];
      const failed = hold?.fail;
      hold = null;
      if (!failed)
        for (const requestId of ids) await page.send('Fetch.continueRequest', { requestId });
    };
    const newCode = async () =>
      (
        await (
          await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
        ).json()
      ).code;

    // 1 Signed-out page, desktop and phone.
    await size(1280, 800, false);
    await page.send('Page.navigate', { url: `${BASE}/` });
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.signed-out')`)) === true,
      'signed-out',
    );
    await page.evaluate('document.fonts.ready.then(() => true)');
    const headings = await page.evaluate(
      `[...document.querySelectorAll('.signed-out h1, .signed-out h2')].map((h) => h.tagName + ':' + h.textContent).join(' | ')`,
    );
    check(
      '1 signed-out outline',
      headings ===
        'H1:Your private assistant | H2:On the computer running the assistant | H2:On a phone',
      headings,
    );
    check('1b lead', (await text('.signed-out .lead')) === "This browser isn't signed in.");
    check(
      '1c footer true in both modes',
      (await text('.signed-out .small')) ===
        'Conversations are saved on the computer running the assistant, not in this browser.',
    );
    await shot('signed-out-desktop');
    await size(390, 844, true);
    await sleep(200);
    await shot('signed-out-phone');
    await size(1280, 800, false);

    // 2 First load: list loading, then failing.
    // From "/" to "/#code=" is only a hash change (no reload): leave the page first.
    await page.send('Page.navigate', { url: 'about:blank' });
    await sleep(200);
    holdRequests((u) => u.includes('/v1/conversations?limit=50'));
    await page.send('Page.navigate', { url: `${BASE}/#code=${await newCode()}` });
    await waitFor(async () => (await text('.conversations .empty')) !== null, 'list placeholder');
    check(
      '2 list loading words',
      (await text('.conversations .empty')) === 'Loading conversations…',
      await text('.conversations .empty'),
    );
    await release();
    await waitFor(
      async () => (await text('.conversations .empty'))?.startsWith('No conversations'),
      'empty',
    );
    check(
      '2b empty list words',
      (await text('.conversations .empty')) ===
        'No conversations yet. Your chats will appear here.',
    );
    check(
      '2c empty chat',
      (await text('.welcome-title')) === 'Ask anything.' &&
        (await text('.welcome .muted')) === "Under each answer you'll see where it was made.",
    );
    check(
      '2d placeholder',
      (await page.evaluate(`document.querySelector('textarea').placeholder`)) ===
        'Message the assistant',
    );
    check(
      '2e keyboard hint shown on desktop, tied to the field',
      await page.evaluate(
        `getComputedStyle(document.querySelector('.composer-hint')).display !== 'none' && document.querySelector('textarea').getAttribute('aria-describedby') === 'composer-hint'`,
      ),
    );
    await shot('empty-desktop');
    holdRequests((u) => u.includes('/v1/conversations?limit=50'), true);
    await page.send('Page.reload');
    await waitFor(
      async () => (await text('.conversations .empty'))?.startsWith("Couldn't"),
      'list failed',
    );
    check(
      '2f list failed words',
      (await text('.conversations .empty')) ===
        "Couldn't load your conversations. Reload the page to try again.",
    );
    hold = null;

    // 3 Load more busy: 51 conversations.
    for (let i = 0; i < 51; i++)
      await fetch(`${BASE}/v1/conversations`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ title: `Chat ${i + 1}` }),
      });
    await page.send('Page.reload');
    await waitFor(
      async () => (await page.evaluate(`document.querySelectorAll('.conv').length`)) === 50,
      '50 rows',
    );
    holdRequests((u) => u.includes('cursor='));
    await page.evaluate(`document.querySelector('button.more').click()`);
    await sleep(200);
    check(
      '3 Load more busy',
      await page.evaluate(
        `(() => { const b = document.querySelector('button.more'); return b.textContent === 'Loading…' && b.disabled; })()`,
      ),
    );
    await release();
    await waitFor(
      async () => (await page.evaluate(`document.querySelectorAll('.conv').length`)) === 51,
      '51 rows',
    );
    check('3b the 51st row arrives', true);

    // 4 Opening another conversation.
    await page.evaluate(`document.querySelectorAll('.conv')[0].click()`);
    await waitFor(async () => (await text('h1.title')) === 'Chat 51', 'first chat');
    holdRequests((u) => /\/v1\/conversations\/[^?]+\?limit=500/.test(u));
    await page.evaluate(`document.querySelectorAll('.conv')[1].click()`);
    await sleep(200);
    check('4 title says Opening…', (await text('h1.title')) === 'Opening…', await text('h1.title'));
    check(
      '4b message area says Opening…, no old messages',
      (await text('.messages .welcome')) === 'Opening…' &&
        (await page.evaluate(`document.querySelectorAll('.msg').length`)) === 0,
    );
    check(
      '4c no Rename/Delete while opening',
      await page.evaluate(`!document.querySelector('.header-actions')`),
    );
    await shot('opening');
    await release();
    await waitFor(async () => (await text('h1.title')) === 'Chat 50', 'second chat');
    check('4d opened', true);

    // 5 Backup hint.
    await page.evaluate(
      `[...document.querySelectorAll('.sidebar button')].find((b) => b.textContent === 'Back up').click()`,
    );
    await waitFor(
      async () =>
        (await page.evaluate(`document.querySelector('.banner')?.textContent ?? ''`)).includes(
          'File: ',
        ),
      'backup',
    );
    check(
      '5 backup hint starts with "File: "',
      true,
      await page.evaluate(
        `document.querySelector('.banner .hint, .banner p:last-of-type')?.textContent ?? ''`,
      ),
    );

    // 6 Devices dialog: "Loading…" until the first load, never "Nothing signed in." meanwhile.
    holdRequests((u) => u.includes('/v1/web/sessions'));
    await page.evaluate(
      `[...document.querySelectorAll('.sidebar button')].find((b) => b.textContent === 'Phones & devices').click()`,
    );
    await sleep(300);
    check(
      '6 devices loading words',
      (await text('.devices li')) === 'Loading…',
      await text('.devices li'),
    );
    await release();
    await waitFor(async () => (await text('.devices li'))?.includes('this one'), 'device list');
    check('6b the list replaces it', true);
    await page.evaluate(`document.querySelector('dialog.panel').close()`);
    await sleep(300);

    const setField = (value) =>
      page.evaluate(`(() => {
        const t = document.querySelector('textarea');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(value)});
        t.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
    const field = () => page.evaluate(`document.querySelector('textarea').value`);

    // 7 Review #1: Stop while still waiting (the gateway has not accepted it): nothing was
    // saved, so the text comes back with "Not sent".
    holdRequests((u) => /\/messages$/.test(u));
    await setField('Stop me early');
    await page.evaluate(`document.querySelector('button.send-button').click()`);
    await waitFor(async () => (await text('.status-line')) !== null, 'waiting');
    await page.evaluate(`document.querySelector('button.send-button.stop').click()`);
    await waitFor(async () => (await text('.not-sent')) !== '', 'Not sent after early Stop');
    hold = null;
    check(
      '7 Stop before the start: text back in the box',
      (await field()) === 'Stop me early',
      await field(),
    );
    check(
      '7b and the "Not sent" line',
      (await text('.not-sent')) === 'Not sent. Your message is back in the box.',
    );
    await setField('');

    // 8 Review #3: pick another chat while an answer runs; it must not pull you back.
    await setField('Say hello in three words.');
    await page.evaluate(`document.querySelector('button.send-button').click()`);
    await waitFor(
      async () =>
        (await page.evaluate(`!!document.querySelector('button.send-button.stop')`)) === true,
      'answering',
    );
    const other = await page.evaluate(
      `[...document.querySelectorAll('.conv')].find((c) => !c.classList.contains('active')).textContent`,
    );
    await page.evaluate(
      `[...document.querySelectorAll('.conv')].find((c) => !c.classList.contains('active')).click()`,
    );
    await waitFor(async () => (await text('h1.title')) === other, 'other chat');
    await setField('draft for the other chat');
    await waitFor(
      async () =>
        (await page.evaluate(`!!document.querySelector('button.send-button.stop')`)) === false,
      'answer end',
      120_000,
    );
    await sleep(1_500);
    check(
      '8 still on the chat you picked',
      (await text('h1.title')) === other,
      await text('h1.title'),
    );
    check('8b its draft untouched', (await field()) === 'draft for the other chat', await field());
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
