#!/usr/bin/env node
// T11 browser check: skip link, the first message of a new chat (no remount), focus after
// picking, rename, the native Devices dialog, and the phone drawer (inert, Escape, scrim,
// Close, focus return), in headless Chrome over the DevTools protocol against a throwaway
// gateway built from dist/. Needs `npm run build`, Ollama with llama3.2:3b, Google Chrome.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3998;
const CHROME_DEBUG_PORT = 9339;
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
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-focus-'));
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
    const key = async (keyName, code = keyName, vk = 0, shift = false) => {
      const base = { key: keyName, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(150);
    };
    const tab = () => key('Tab', 'Tab', 9);
    const escape = () => key('Escape', 'Escape', 27);
    const active = () =>
      page.evaluate(
        `(() => { const a = document.activeElement; return a ? (a.getAttribute('aria-label') || a.id || a.className || a.tagName) + '|' + a.tagName + '|' + (a.textContent || '').trim().slice(0, 40) : 'none'; })()`,
      );
    const click = (sel) => page.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const clickText = (sel, text) =>
      page.evaluate(
        `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}).click()`,
      );
    const shot = async (name) => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(new URL(`focus-${name}.png`, OUT), Buffer.from(data, 'base64'));
    };

    await size(1280, 800, false);
    const { code } = await (
      await fetch(`${BASE}/v1/web/codes`, { method: 'POST', headers: auth, body: '{}' })
    ).json();
    await page.send('Page.navigate', { url: `${BASE}/#code=${code}` });
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('textarea')`)) === true,
      'page',
    );
    await sleep(300);

    // Skip link: first Tab stop, focuses the field, address unchanged.
    await page.evaluate(`document.activeElement?.blur()`);
    await tab();
    check(
      '1 skip link is the first Tab stop',
      (await active()).includes('Skip to the message box'),
      await active(),
    );
    await shot('skip');
    await key('Enter', 'Enter', 13);
    check(
      '1b skip link focuses the message box',
      (await active()).startsWith('Message|TEXTAREA'),
      await active(),
    );
    check(
      '1c address unchanged',
      (await page.evaluate('location.hash')) === '',
      await page.evaluate('location.hash'),
    );

    // First message in a NEW chat refused: the view is not remounted, text and focus stay.
    await page.evaluate(`(() => {
      const s = document.querySelector('select.model');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'not-installed:1b');
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await page.evaluate(`document.querySelector('textarea').focus()`);
    await page.send('Input.insertText', { text: 'First message, refused.' });
    await click('button.send-button');
    await waitFor(
      async () => (await page.evaluate(`document.querySelector('.not-sent').textContent`)) !== '',
      'Not sent',
    );
    check(
      '2 new chat, refused first message: text back in the box',
      (await page.evaluate(`document.querySelector('textarea').value`)) ===
        'First message, refused.',
    );
    check(
      '2b focus still in the box',
      (await active()).startsWith('Message|TEXTAREA'),
      await active(),
    );

    // First message in a NEW chat answered: focus stays, the status line shows.
    await page.evaluate(`(() => {
      const s = document.querySelector('select.model');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'llama3.2:3b');
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await click('.new-chat');
    await sleep(200);
    check(
      '3 New chat moves focus to the message box',
      (await active()).startsWith('Message|TEXTAREA'),
      await active(),
    );
    await page.send('Input.insertText', { text: 'Say hi in three words.' });
    await key('Enter', 'Enter', 13);
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.status-line')`)) === true,
      'status line',
    );
    check(
      '3b first message of a new chat: focus stays in the box',
      (await active()).startsWith('Message|TEXTAREA'),
      await active(),
    );
    await waitFor(
      async () => (await page.evaluate(`!!document.querySelector('.status-line')`)) === false,
      'answer',
      120_000,
    );
    await sleep(500);

    // Picking a conversation: focus on its title.
    await page.evaluate(`document.querySelectorAll('.conv')[0].click()`);
    await sleep(500);
    check(
      '4 picking a conversation focuses its title',
      (await active()).includes('|H1|'),
      await active(),
    );

    // Rename: field focused with text selected; Escape returns focus to Rename.
    await clickText('.header-actions button', 'Rename');
    await sleep(200);
    check(
      '5 rename field focused, text selected',
      await page.evaluate(
        `(() => { const i = document.activeElement; return i.tagName === 'INPUT' && i.selectionStart === 0 && i.selectionEnd === i.value.length && i.value.length > 0; })()`,
      ),
    );
    await escape();
    await sleep(100);
    check(
      '5b Escape cancels, focus back on Rename',
      (await active()).includes('Rename'),
      await active(),
    );

    // Devices dialog: native, title focused, Escape closes, focus back to "Phones & devices".
    await clickText('.sidebar button', 'Phones & devices');
    await sleep(400);
    check(
      '6 dialog open as a modal',
      await page.evaluate(
        `!!document.querySelector('dialog.panel[open]') && document.querySelector('dialog.panel').matches(':modal')`,
      ),
    );
    check(
      '6b focus on the dialog title',
      (await active()).includes('devices-title'),
      await active(),
    );
    // A modal dialog keeps Tab out of the page behind. Past its last control Chrome moves focus
    // to its own toolbar, which a headless page reports as <body>: that is not the page.
    const stops = [];
    for (let i = 0; i < 12; i++) {
      await tab();
      stops.push(
        await page.evaluate(
          `document.activeElement === document.body ? 'body' : document.activeElement.closest('dialog') ? 'dialog' : 'PAGE:' + document.activeElement.className`,
        ),
      );
    }
    check(
      '6c Tab never reaches the page behind',
      !stops.some((x) => x.startsWith('PAGE')),
      stops.join(','),
    );
    await shot('dialog-desktop');
    await escape();
    await sleep(200);
    check('6d Escape closes it', await page.evaluate(`!document.querySelector('dialog.panel')`));
    check(
      '6e focus back on "Phones & devices"',
      (await active()).includes('Phones & devices'),
      await active(),
    );

    // Phone: drawer.
    await size(390, 844, true);
    await sleep(300);
    check(
      '7 closed drawer is inert',
      await page.evaluate(`document.querySelector('nav.sidebar').inert === true`),
    );
    check(
      '7b menu says collapsed',
      await page.evaluate(
        `document.querySelector('button.menu').getAttribute('aria-expanded') === 'false' && document.querySelector('button.menu').getAttribute('aria-controls') === 'conversation-list'`,
      ),
    );
    await click('button.menu');
    await sleep(400);
    check('7c open: focus on New chat', (await active()).includes('New chat'), await active());
    check(
      '7d open: page behind inert, menu expanded',
      await page.evaluate(
        `document.querySelector('main').inert === true && document.querySelector('button.menu').getAttribute('aria-expanded') === 'true'`,
      ),
    );
    await shot('drawer-phone');
    await escape();
    await sleep(300);
    check(
      '7e Escape closes, focus on the menu button',
      (await active()).startsWith('Conversations|BUTTON'),
      await active(),
    );
    await click('button.menu');
    await sleep(300);
    await click('.scrim');
    await sleep(300);
    check(
      '7f scrim tap closes, focus on the menu button',
      (await active()).startsWith('Conversations|BUTTON'),
      await active(),
    );
    await click('button.menu');
    await sleep(300);
    await click('button[aria-label="Close conversations"]');
    await sleep(300);
    check(
      '7g Close closes, focus on the menu button',
      (await active()).startsWith('Conversations|BUTTON'),
      await active(),
    );
    await click('button.menu');
    await sleep(300);
    await page.evaluate(`document.querySelectorAll('.conv')[0].click()`);
    await sleep(500);
    check(
      '7h picking closes the drawer, focus on the title',
      (await active()).includes('|H1|') &&
        (await page.evaluate(`document.querySelector('nav.sidebar').inert === true`)),
      await active(),
    );

    // Phone: dialog from the drawer; closing returns focus to the menu button.
    await click('button.menu');
    await sleep(300);
    await clickText('.sidebar button', 'Phones & devices');
    await sleep(400);
    await shot('dialog-phone');
    await click('dialog.panel button[aria-label="Close"]');
    await sleep(300);
    check(
      '8 phone: closing the dialog returns focus to the menu button',
      (await active()).startsWith('Conversations|BUTTON'),
      await active(),
    );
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
