#!/usr/bin/env node
// T6 hand check of the Light / Dark / System switch in headless Chrome: each option sets the
// theme and the saved value, a reload keeps it, System removes the key and follows the device
// live. Throwaway gateway from dist/ (no Ollama needed). Writes look/theme-*.png.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3995;
const CHROME_DEBUG_PORT = 9336;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = `http://localhost:${GATEWAY_PORT}`;
const OUT = new URL('./look/', import.meta.url);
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

const state = (page) =>
  page.evaluate(`({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem('llm-gateway.theme'),
    checked: document.querySelector('.theme-option input:checked')?.value })`);
const pick = (page, value) =>
  page.evaluate(
    `document.querySelector('.theme-option input[value="${value}"]').closest('label').click()`,
  );
const device = (page, scheme) =>
  page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: scheme }],
  });

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-theme-'));
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: String(GATEWAY_PORT),
    LOG_LEVEL: 'warn',
    RATE_LIMIT_MAX: '1000',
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
  const results = [];
  const check = (name, ok, got) => results.push({ name, ok, got });
  try {
    await waitFor(async () => (await fetch(`${BASE}/healthz`)).ok, 'gateway');
    const { apiKey } = JSON.parse(readFileSync(join(dataDir, 'local-credentials.json'), 'utf8'));
    const auth = { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' };
    const page = await connect();
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1180,
      height: 760,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await device(page, 'light');
    const { code } = await (
      await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    await page.send('Page.navigate', { url: `${BASE}/#code=${code}` });
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.theme-switch')`)) === true,
      'page',
    );

    let s = await state(page);
    check(
      'first visit: System, follows the light device',
      s.checked === 'system' && s.theme === 'light' && s.saved === null,
      s,
    );
    await device(page, 'dark');
    await sleep(200);
    s = await state(page);
    check('System follows the device live (now dark)', s.theme === 'dark', s);
    await pick(page, 'light');
    await sleep(200);
    s = await state(page);
    check(
      'Light: light theme, saved "light"',
      s.theme === 'light' && s.saved === 'light' && s.checked === 'light',
      s,
    );
    const { data: lightShot } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('theme-light-chosen.png', OUT), Buffer.from(lightShot, 'base64'));
    await page.send('Page.reload');
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.theme-switch')`)) === true,
      'reload',
    );
    s = await state(page);
    check('reload keeps Light on a dark device', s.theme === 'light' && s.checked === 'light', s);
    await pick(page, 'dark');
    await device(page, 'light');
    await sleep(200);
    s = await state(page);
    check(
      'Dark stays dark when the device turns light',
      s.theme === 'dark' && s.saved === 'dark',
      s,
    );
    const { data: darkShot } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('theme-dark-chosen.png', OUT), Buffer.from(darkShot, 'base64'));
    await pick(page, 'system');
    await sleep(200);
    s = await state(page);
    check(
      'System removes the saved value and follows the light device',
      s.saved === null && s.theme === 'light',
      s,
    );
    // Keyboard: arrow keys move the choice inside the group (native radios).
    await page.evaluate(`document.querySelector('.theme-option input:checked').focus()`);
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'ArrowLeft',
      code: 'ArrowLeft',
      windowsVirtualKeyCode: 37,
    });
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'ArrowLeft',
      code: 'ArrowLeft',
      windowsVirtualKeyCode: 37,
    });
    await sleep(200);
    s = await state(page);
    check('ArrowLeft from System selects Dark', s.checked === 'dark' && s.theme === 'dark', s);
    const { data: focusShot } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL('theme-keyboard-focus.png', OUT), Buffer.from(focusShot, 'base64'));
    page.close();
  } finally {
    chrome.kill();
    gateway.kill('SIGINT');
    await sleep(500);
    rmSync(dataDir, { recursive: true, force: true });
  }
  for (const r of results)
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' ' + JSON.stringify(r.got)}`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
