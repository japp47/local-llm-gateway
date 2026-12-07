#!/usr/bin/env node
// T9 browser check: the send outcomes on the real page, in headless Chrome over the DevTools
// protocol, against a throwaway gateway built from dist/ (single-user, temp data folder).
//   1 waiting status line, then "Writing…", then "Answer ready." + the text in the status region
//   2 Stop: "Stopped." announced, focus in the message box, text not put back
//   3 refused (a model that is not installed): banner, text back in the box, "Not sent" line
//   4 the bug: gateway killed mid-answer -> unreachable banner, text NOT put back, no "Not sent"
// Needs `npm run build`, Ollama with llama3.2:3b, Google Chrome. Writes status-*.png to look/.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3996;
const CHROME_DEBUG_PORT = 9337;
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
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-status-'));
  let gateway = startGateway(dataDir);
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
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 2,
      mobile: false,
    });
    const shot = async (name) => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(new URL(`status-${name}.png`, OUT), Buffer.from(data, 'base64'));
    };
    const signIn = async () => {
      const { code } = await (
        await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
      ).json();
      await page.send('Page.navigate', { url: `${BASE}/#code=${code}` });
      await waitFor(
        async () => (await page.evaluate(`!!document.querySelector('textarea')`)) === true,
        'page',
      );
    };
    const type = async (text) => {
      await page.evaluate(`document.querySelector('textarea').focus()`);
      await page.send('Input.insertText', { text });
    };
    const clickSend = () => page.evaluate(`document.querySelector('button.send-button').click()`);
    const text = (sel) =>
      page.evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
    const region = () => text('.layout > [role="status"]');
    const focusIsField = () => page.evaluate(`document.activeElement?.tagName === 'TEXTAREA'`);
    const field = () => page.evaluate(`document.querySelector('textarea').value`);

    await signIn();

    // 1 waiting -> writing -> done
    await type('Say hello in five words.');
    await clickSend();
    await waitFor(async () => (await text('.status-line')) !== null, 'status line');
    const firstLine = await text('.status-line');
    check(
      '1a status line while waiting or writing',
      /^(Waiting for the answer to start…|Writing…)/.test(firstLine),
      firstLine,
    );
    // Not checked here: the first message of a new chat remounts the view when the chat gets its
    // id, which drops focus (the bug T11 fixes with viewKey). Checked in 2 instead.
    await shot('waiting');
    await waitFor(async () => (await region())?.startsWith('Answer ready.'), 'Answer ready');
    const done = await region();
    check('1c "Answer ready." + the text announced', done.length > 'Answer ready. '.length, done);
    check('1d status line gone after the answer', (await text('.status-line')) === null);
    check(
      '1e message list is not a live region',
      (await page.evaluate(`document.querySelector('.messages').getAttribute('aria-live')`)) ===
        null,
    );

    // 2 Stop
    await type(LONG);
    await clickSend();
    check('1b focus in the field after Send by click (existing chat)', await focusIsField());
    await waitFor(async () => (await text('.status-line')) === 'Writing…', 'Writing…', 120_000);
    await shot('writing');
    await page.evaluate(`document.querySelector('button.send-button.stop').click()`);
    await waitFor(async () => (await region()) === 'Stopped.', 'Stopped.');
    check('2a "Stopped." announced', true);
    check('2b focus in the field after Stop', await focusIsField());
    check('2c text not put back after Stop', (await field()) === '');
    const conversationId = (
      await (await fetch(`${BASE}/v1/conversations?limit=1`, { headers: auth })).json()
    ).data[0].id;
    const lastSaved = async () =>
      (
        await (await fetch(`${BASE}/v1/conversations/${conversationId}`, { headers: auth })).json()
      ).messages.at(-1);
    await waitFor(async () => (await lastSaved()).role === 'assistant', 'saved part', 5_000);
    check('2d the gateway saved the part', true, (await lastSaved()).status);
    const lastNote = () =>
      page.evaluate(
        `[...document.querySelectorAll('.msg.assistant')].at(-1)?.querySelector('.note')?.textContent ?? null`,
      );
    await waitFor(async () => (await lastNote()) !== null, 'note', 3_000).catch(() => {});
    const note = await lastNote();
    check('2e the page shows the saved part with its note', note !== null, note ?? 'missing');

    // 3 refused: a model the gateway allows but Ollama does not have
    await page.evaluate(`(() => {
      const s = document.querySelector('select.model');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'not-installed:1b');
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await type('This one is refused.');
    await clickSend();
    await waitFor(async () => (await text('.not-sent')) !== '', 'Not sent');
    check(
      '3a "Not sent" line',
      (await text('.not-sent')) === 'Not sent. Your message is back in the box.',
    );
    check('3b text back in the box', (await field()) === 'This one is refused.', await field());
    check(
      '3c banner shows the gateway words',
      (await text('[role="alert"]')) !== null,
      await text('[role="alert"]'),
    );
    await shot('refused');
    await type(' ');
    check('3d "Not sent" clears when typing', (await text('.not-sent')) === '');
    await page.evaluate(`(() => {
      const s = document.querySelector('select.model');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'llama3.2:3b');
      s.dispatchEvent(new Event('change', { bubbles: true }));
      const t = document.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

    // 4 the bug: the gateway dies mid-answer
    await type(LONG);
    await clickSend();
    await waitFor(async () => (await text('.status-line')) === 'Writing…', 'Writing…', 120_000);
    gateway.kill('SIGKILL');
    await waitFor(async () => (await text('.status-line')) === null, 'end of the answer');
    await sleep(300);
    const alert = await text('[role="alert"]');
    check('4a unreachable banner', /isn't running/.test(alert ?? ''), alert);
    check('4b text NOT put back (the question was saved)', (await field()) === '', await field());
    check('4c no "Not sent" line', (await text('.not-sent')) === '');
    await shot('dropped');
    gateway = null;
    page.close();
  } finally {
    chrome.kill();
    gateway?.kill('SIGINT');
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
