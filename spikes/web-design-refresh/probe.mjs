#!/usr/bin/env node
// Spike T1, F6: loads the built page (signed-out view, no model needed) in headless Chrome and
// measures what the plan asks: requests per font file and to other hosts, the theme attribute
// for each (saved choice, device scheme) pair, layout shift, and which fonts are in use.
// Needs `npm run build` and Google Chrome. Writes spikes/web-design-refresh/results.json and
// screenshots next to it. Throwaway data folder; nothing of yours is touched.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY_PORT = 3993;
const CHROME_DEBUG_PORT = 9334;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE_URL = `http://localhost:${GATEWAY_PORT}/`;
const OUT = new URL('./', import.meta.url);
const SETTLE_MS = 1_500;

const CASES = [
  { saved: null, deviceDark: false, expect: 'light' },
  { saved: null, deviceDark: true, expect: 'dark' },
  { saved: 'light', deviceDark: true, expect: 'light' },
  { saved: 'dark', deviceDark: false, expect: 'dark' },
  { saved: 'nonsense', deviceDark: true, expect: 'dark' },
];

async function waitFor(check, what) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function startGateway(dataDir) {
  const env = { ...process.env, DATA_DIR: dataDir, PORT: String(GATEWAY_PORT) };
  delete env.DATABASE_URL;
  delete env.REDIS_URL;
  return spawn(process.execPath, ['dist/src/server.js'], { env, stdio: 'ignore' });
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
  const listeners = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method) listeners.forEach((listen) => listen(message));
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
  return {
    send,
    evaluate,
    onEvent: (listen) => listeners.push(listen),
    close: () => socket.close(),
  };
}

async function runCase(page, testCase, index) {
  const requests = [];
  page.onEvent((message) => {
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
  });
  await page.send('Network.clearBrowserCache');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: testCase.deviceDark ? 'dark' : 'light' }],
  });
  const seed =
    testCase.saved === null
      ? `localStorage.removeItem('llm-gateway.theme')`
      : `localStorage.setItem('llm-gateway.theme', ${JSON.stringify(testCase.saved)})`;
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: seed });
  await page.send('Page.navigate', { url: PAGE_URL });
  await sleep(SETTLE_MS);
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });

  const measured = await page.evaluate(`(async () => {
    await document.fonts.ready;
    const shifts = performance.getEntriesByType('layout-shift');
    const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.unicodeRange.slice(0, 12));
    const title = document.querySelector('h1');
    return {
      theme: document.documentElement.dataset.theme ?? null,
      layoutShift: shifts.reduce((sum, entry) => sum + entry.value, 0),
      loadedFaces: loaded,
      titleFont: title ? getComputedStyle(title).fontFamily : null,
      bodyFont: getComputedStyle(document.body).fontFamily,
    };
  })()`);
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(new URL(`case-${index}.png`, OUT), Buffer.from(shot.data, 'base64'));
  const fontRequests = requests.filter((url) => url.endsWith('.woff2'));
  const perFile = {};
  for (const url of fontRequests)
    perFile[url.split('/').pop()] = (perFile[url.split('/').pop()] ?? 0) + 1;
  return {
    ...testCase,
    ...measured,
    themeOk: measured.theme === testCase.expect,
    otherHosts: requests.filter((url) => !url.startsWith(`http://localhost:${GATEWAY_PORT}`)),
    fontRequestsPerFile: perFile,
  };
}

async function main() {
  const dataDir = mkdtempSync(join(tmpdir(), 'llmgw-probe-'));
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
    await waitFor(async () => (await fetch(`${PAGE_URL}healthz`)).ok, 'gateway');
    const page = await connect();
    await page.send('Page.enable');
    await page.send('Network.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1180,
      height: 760,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const results = [];
    for (const [index, testCase] of CASES.entries())
      results.push(await runCase(page, testCase, index));
    const fontHead = await fetch(
      `${PAGE_URL}assets/` + Object.keys(results[0].fontRequestsPerFile)[0],
    );
    const report = {
      results,
      fontResponse: {
        status: fontHead.status,
        type: fontHead.headers.get('content-type'),
        cache: fontHead.headers.get('cache-control'),
      },
    };
    writeFileSync(new URL('results.json', OUT), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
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
