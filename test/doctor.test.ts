// The gateway's self-checks (startup log and GET /v1/doctor). Unit suite: no services;
// single-user mode in a temp folder and a fake Ollama.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createConfig } from '../src/config.js';
import { ollamaUnavailable } from '../src/providers/ollama-errors.js';
import type { InstalledModel, LoadedModel } from '../src/providers/ollama-models.js';
import { databaseCheck, type OllamaInfo } from '../src/services/doctor.js';
import { addUser, FakeProvider } from './helpers.js';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

const llama: InstalledModel = {
  name: 'llama3.2:3b',
  sizeBytes: 2_019_393_189,
  capabilities: ['completion'],
  arch: { blockCount: 28, headCountKv: 8, keyLength: 128, valueLength: 128 },
};

function fakeOllama(installed: InstalledModel[] = [llama], loaded: LoadedModel[] = []) {
  const o = {
    down: false,
    installed: installed,
    loaded: loaded,
  };
  const info: OllamaInfo = {
    version: async () => {
      if (o.down) throw ollamaUnavailable();
      return '0.35.1';
    },
    installed: async () => {
      if (o.down) throw ollamaUnavailable();
      return o.installed;
    },
    loaded: async () => o.loaded,
  };
  return { o, info };
}

async function doctor(ollama: OllamaInfo, env: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'llmgw-doctor-'));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const config = createConfig({ DATA_DIR: join(root, 'data'), LOG_LEVEL: 'silent', ...env });
  const { app, deps } = await buildApp({
    config,
    provider: new FakeProvider(),
    ollama,
    totalMemoryBytes: 16 * 2 ** 30,
  });
  cleanup.push(() => app.close());
  const a = await addUser(deps, 'me@local');
  const res = await app.inject({ method: 'GET', url: '/v1/doctor', headers: a.headers });
  return {
    status: res.statusCode,
    body: res.json() as {
      mode: string;
      checks: Array<{ id: string; status: string; message: string; hint?: string }>;
    },
    app,
  };
}

describe('GET /v1/doctor', () => {
  it('all good: Ollama, a model that fits, an up-to-date database', async () => {
    const { status, body } = await doctor(fakeOllama().info);
    expect(status).toBe(200);
    expect(body.mode).toBe('single');
    expect(body.checks).toEqual([
      { id: 'ollama', status: 'ok', message: 'Ollama 0.35.1 is running.' },
      {
        id: 'model',
        status: 'ok',
        message: 'Model llama3.2:3b is ready: needs about 2.6 of 8.0 GB.',
      },
      // The rest of the message depends on this machine's ~/.ollama/server.json.
      {
        id: 'privacy',
        status: 'ok',
        message: expect.stringMatching(/^Messages are answered on this computer\./),
      },
      { id: 'database', status: 'ok', message: 'The database (SQLite) is up to date.' },
    ]);
  });

  it('privacy: names blocked cloud models; warns when cloud models are allowed or Ollama is remote', async () => {
    const cloud = { name: 'gemma4:cloud', sizeBytes: 400, capabilities: ['completion'] };
    const { o, info } = fakeOllama();
    o.installed = [...o.installed, cloud];
    const blocked = (await doctor(info)).body.checks.find((c) => c.id === 'privacy');
    expect(blocked).toMatchObject({
      status: 'ok',
      message: expect.stringContaining('1 cloud model in Ollama (gemma4:cloud) is blocked.'),
    });

    const allowed = (await doctor(info, { CLOUD_MODELS: 'allow' })).body.checks.find(
      (c) => c.id === 'privacy',
    );
    expect(allowed).toMatchObject({
      status: 'warn',
      hint: expect.stringContaining('remove CLOUD_MODELS=allow'),
    });

    const remote = (
      await doctor(info, { OLLAMA_URL: 'http://ollama.example.com:11434' })
    ).body.checks.find((c) => c.id === 'privacy');
    expect(remote).toMatchObject({
      status: 'warn',
      message: 'Ollama is at ollama.example.com, on the internet: messages leave this network.',
    });
  });

  it('Ollama down: says so with the fix, skips the model checks, still checks the database', async () => {
    const { o, info } = fakeOllama();
    o.down = true;
    const { body } = await doctor(info);
    expect(body.checks.map((c) => [c.id, c.status])).toEqual([
      ['ollama', 'fail'],
      ['database', 'ok'],
    ]);
    expect(body.checks[0]).toMatchObject({
      message: "Ollama isn't running.",
      hint: 'Open the Ollama app (or run: ollama serve), then try again.',
    });
  });

  it('nothing downloaded: names the model to pull for this memory size', async () => {
    const { body } = await doctor(fakeOllama([]).info);
    expect(body.checks.find((c) => c.id === 'model')).toMatchObject({
      status: 'fail',
      hint: 'Run: ollama pull qwen3:8b',
    });
  });

  it('DEFAULT_MODEL not downloaded: the exact pull command', async () => {
    const { body } = await doctor(fakeOllama().info, { DEFAULT_MODEL: 'qwen3:4b' });
    expect(body.checks.find((c) => c.id === 'model')).toMatchObject({
      status: 'fail',
      hint: 'Run: ollama pull qwen3:4b',
    });
  });

  it('a loaded model that spilled to the CPU is a warning', async () => {
    const loaded = [{ name: 'llama3.2:3b', sizeBytes: 100, vramBytes: 50, contextLength: 4096 }];
    const { body } = await doctor(fakeOllama([llama], loaded).info);
    expect(body.checks.find((c) => c.id === 'fit')).toMatchObject({ status: 'warn' });
    expect(body.checks.find((c) => c.id === 'fit')!.message).toContain('50% on the GPU');
  });

  it('a model loaded with the asked size says so', async () => {
    const loaded = [{ name: 'llama3.2:3b', sizeBytes: 100, vramBytes: 100, contextLength: 4096 }];

    const { body } = await doctor(fakeOllama([llama], loaded).info);

    expect(body.checks.find((c) => c.id === 'fit')).toEqual({
      id: 'fit',
      status: 'ok',
      message:
        'llama3.2:3b is loaded and fully on the GPU, with room for 4096 tokens of conversation, as the gateway asked.',
    });
  });

  it('a model loaded with another size is a warning that names both sizes', async () => {
    const loaded = [{ name: 'llama3.2:3b', sizeBytes: 100, vramBytes: 100, contextLength: 2048 }];

    const { body } = await doctor(fakeOllama([llama], loaded).info);

    const fit = body.checks.find((c) => c.id === 'fit')!;
    expect(fit.status).toBe('warn');
    expect(fit.message).toContain('room for 2048 tokens');
    expect(fit.message).toContain('asked for 4096');
  });

  it("an older Ollama that doesn't report the size: no claim about it", async () => {
    const loaded = [{ name: 'llama3.2:3b', sizeBytes: 100, vramBytes: 100 }];

    const { body } = await doctor(fakeOllama([llama], loaded).info);

    expect(body.checks.find((c) => c.id === 'fit')).toMatchObject({
      status: 'ok',
      message: 'llama3.2:3b is loaded and fully on the GPU.',
    });
  });

  it('warns when the asked size makes the model too big for memory, naming a size that fits', async () => {
    const { body } = await doctor(fakeOllama().info, {
      DEFAULT_MODEL: 'llama3.2:3b',
      MODEL_CONTEXT_TOKENS: '131072',
    });

    const context = body.checks.find((c) => c.id === 'context')!;
    expect(context.status).toBe('warn');
    expect(context.message).toContain('MODEL_CONTEXT_TOKENS=131072');
    expect(context.hint).toContain('54272');
  });

  it('without DEFAULT_MODEL: blames the asked size, not the model, when a smaller size would fit', async () => {
    const { body } = await doctor(fakeOllama().info, { MODEL_CONTEXT_TOKENS: '131072' });

    expect(body.checks.find((c) => c.id === 'model')).toMatchObject({
      status: 'fail',
      message: expect.stringContaining('MODEL_CONTEXT_TOKENS=131072'),
      hint: 'Set MODEL_CONTEXT_TOKENS to 54272 or less, or choose a smaller model (see: llm models).',
    });
  });

  it('has no context check when the asked size fits (the default)', async () => {
    const { body } = await doctor(fakeOllama().info, { DEFAULT_MODEL: 'llama3.2:3b' });

    expect(body.checks.map((c) => c.id)).not.toContain('context');
  });

  it("has no context check when Ollama runs on another computer (its memory can't be seen)", async () => {
    const { body } = await doctor(fakeOllama().info, {
      DEFAULT_MODEL: 'llama3.2:3b',
      MODEL_CONTEXT_TOKENS: '131072',
      OLLAMA_URL: 'http://192.168.1.20:11434',
    });

    expect(body.checks.map((c) => c.id)).not.toContain('context');
  });

  it('needs an API key', async () => {
    const { app } = await doctor(fakeOllama().info);
    expect((await app.inject({ method: 'GET', url: '/v1/doctor' })).statusCode).toBe(401);
  });
});

describe('database check', () => {
  const store = (ok: boolean, applied: number, available: number) => ({
    ping: async () => ok,
    migrationStatus: async () => ({ applied, available }),
  });

  it('server mode, migrations pending: tells you to run db:migrate', async () => {
    expect(await databaseCheck(store(true, 2, 3), 'server')).toMatchObject({
      status: 'fail',
      message: 'The database needs an update (2 of 3 changes applied).',
      hint: 'Run: npm run db:migrate',
    });
  });

  it('Postgres not answering: how to start it', async () => {
    expect(await databaseCheck(store(false, 0, 3), 'server')).toMatchObject({
      status: 'fail',
      hint: 'Check that Postgres is running: docker compose up -d postgres',
    });
  });

  it('a database from a newer version is a warning, not a failure', async () => {
    expect((await databaseCheck(store(true, 4, 3), 'single')).status).toBe('warn');
  });
});
