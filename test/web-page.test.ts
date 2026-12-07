// The web page's security headers and font serving. Unit suite: no services.
// The CSP is pinned as a literal: the design refresh bundles fonts from the gateway itself and
// must not loosen it (no font-src for another host, no inline styles).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createConfig } from '../src/config.js';
import { CONTENT_SECURITY_POLICY } from '../src/routes/web-page.js';
import type { OllamaInfo } from '../src/services/doctor.js';
import { FakeProvider, FIXTURE_WEB_ROOT } from './helpers.js';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function page() {
  const root = mkdtempSync(join(tmpdir(), 'llmgw-page-'));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const config = createConfig({
    DATA_DIR: join(root, 'data'),
    LOG_LEVEL: 'silent',
    ALLOWED_MODELS: 'fake-model',
    DEFAULT_MODEL: 'fake-model',
  });
  const ollama: OllamaInfo = {
    version: async () => 'x',
    installed: async () => [],
    loaded: async () => [],
  };
  const { app } = await buildApp({
    config,
    provider: new FakeProvider(),
    ollama,
    webRoot: FIXTURE_WEB_ROOT,
  });
  cleanup.push(() => app.close());
  return app;
}

describe('web page', () => {
  it('keeps the strict CSP: everything from the gateway itself, no inline code', async () => {
    const app = await page();

    const response = await app.inject({ method: 'GET', url: '/' });

    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
        "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
    );
    expect(response.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
  });

  it('serves a bundled font as font/woff2, cached for good (its name carries a hash)', async () => {
    const app = await page();

    const response = await app.inject({ method: 'GET', url: '/assets/fixture.woff2' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('font/woff2');
    expect(String(response.headers['cache-control'])).toContain('immutable');
  });
});
