# TypeScript patterns for this repo

Defaults, taken from code that already exists here. **If the code nearby does it differently
for a reason, follow the code** and mention it in the report. Paths are real; open them for
the full version.

## Contents
1. Config (fail fast)
2. Composition root and dependency injection
3. Errors and their mapping
4. Logging
5. Outbound calls: timeouts, abort, streams
6. Concurrency: semaphore, leases, disconnects
7. Startup and shutdown
8. ESM and TypeScript rules
9. Testing patterns
10. CLI specifics

---

## 1. Config (fail fast)

`src/config.ts` is the only reader of `process.env`. It parses with zod once and derives
everything else (`mode`, `models`, `webHosts`, `listenHost`).

```ts
const Env = z.object({
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  // Empty string counts as unset, so `DATABASE_URL= npm run dev` means single-user mode.
  WEB_HOSTS: optionalString,
  CLOUD_MODELS: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['block', 'allow']).default('block')),
});
```

Rules:
- New setting: default = today's behaviour; comment says what it does in plain words;
  add to `.env.example`; add a parsing test (see `test/single-mode.test.ts` style).
- Enums over free strings for modes and switches.
- Services receive config values through `buildApp`, not by importing `config`.
- Never log the parsed config wholesale (it holds `DATABASE_URL` with a password).
- A typo'd value must fail at startup with a sentence that names the variable
  (`LEASE_SECONDS=180S` is the classic).

## 2. Composition root and dependency injection

`buildApp({ config, provider, storage, ... })` in `src/app.ts` builds everything: storage,
semaphore, metrics, provider, models service, auth, web sessions, routes. Tests pass fakes
through the same options (`FakeProvider`, `networkHosts`, `totalMemoryBytes`, `webRoot`).

```ts
// A service takes what it needs; no imports of app-wide singletons.
export class ModelsService {
  constructor(private readonly opts: { source: ModelSource; allowCloud: boolean; /* ... */ }) {}
}
```

- New dependency of a service: add it to the constructor and wire it in `buildApp`.
- New option on `buildApp` only when a test needs to replace it.
- Storage: `deps.repos.*` / `deps.storage` only. Ports in `storage/ports.ts`, domain types
  in `storage/types.ts`; both adapters implement the port.

## 3. Errors and their mapping

```ts
// src/lib/errors.ts
throw new AppError(404, 'conversation_not_found', 'conversation not found');
throw new AppError(403, 'cloud_model_blocked', 'This model runs on ollama.com …', {
  hint: 'Set CLOUD_MODELS=allow to use cloud models.',
});
```

- One error handler (`app.setErrorHandler` in `app.ts`) maps `AppError`, `ZodError` (400
  `invalid_request`) and everything else (500 `internal_error`, logged once).
- Body: `{ error: { code, message, hint?, request_id } }`. `code` never changes once shipped.
- Provider errors: `ProviderError` with `code` in `ollama_unavailable | model_not_installed |
  model_too_large | model_stopped | provider_error`. Wording and classification live only in
  `providers/ollama-errors.ts`; HTTP status only in `services/provider-errors.ts`.
- After the SSE stream has started, errors go out as an `error` event with the same shape,
  never as a thrown HTTP error.
- Domain-specific error classes exist where a caller branches on them (`QueueFullError`,
  `ContextTooLargeError`, `BackupError`, `StartupError`). Add one only for that reason.

## 4. Logging

- Fastify's pino logger: `req.log.info({ conversationId, model }, 'generation done')`,
  `app.log.warn(...)`. Fields first, short message second.
- Request id is attached by Fastify; include ids (conversation, generation), never content.
- `console.error` is allowed only before the logger exists (`server.ts` startup failures)
  and in the CLI, where output is the product.
- Levels: `error` = someone should look; `warn` = degraded but handled (model spilled to
  CPU, context mismatch); `info` = lifecycle and per-request summaries; `debug` = off by default.

## 5. Outbound calls: timeouts, abort, streams

```ts
// A short call: its own timeout.
const r = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(TIMEOUT_MS) });

// A streamed answer: the client's signal, so a disconnect stops Ollama too.
const res = await fetch(url, { method: 'POST', body, signal: req.signal });
return this.stream(res, req.signal);            // keep `res`, not just `res.body`

private async *stream(res: Response, signal?: AbortSignal) {
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) { /* ... */ }
}
```

- Keep a reference to the `Response` for as long as you read its body. Node's fetch (undici)
  cancels the body of a garbage-collected Response, and a cancelled body ends silently: the
  answer stops early and is saved as complete. `test/ollama-stream-gc.test.ts` guards this.
- Combine signals with `AbortSignal.any([a, b])` when both a timeout and the client matter.
- Validate external JSON with zod (or the parsers in `providers/`) before using it.
- Retry only idempotent reads, a bounded number of times. Never retry a chat request: the
  user would get two answers.

## 6. Concurrency: semaphore, leases, disconnects

The generation flow is in `services/conversation.service.ts`:
auth → rate limit → model check → **lease** (one running answer per conversation) → context
builder → **semaphore** (admission) → open provider stream → save user message → reply 200
→ stream → persist assistant message and `generations` row.

- Release order matters: every path (success, provider refusal, disconnect, exception)
  releases the semaphore slot and the lease. Use `try/finally`.
- A refusal at open is a plain HTTP error and saves nothing.
- A disconnect after some text saves the assistant message as `partial`.
- Admission control stays in-process in both modes; rate limiting is Redis or in-memory
  depending on config. Don't add a distributed lock.

## 7. Startup and shutdown

- `server.ts`: parse config, build the app (opens and migrates storage; single-user mode
  also takes `gateway.lock`), listen, then run the doctor checks (they warn, never exit).
- `app.addHook('onClose', ...)` closes what the app opened (storage it owns, timers).
- Startup failures print one sentence the user can act on and exit non-zero; no stack trace.

## 8. ESM and TypeScript rules

- ESM everywhere; import local files with the `.js` suffix (`'./receipt.js'`).
- TypeScript 7 strict. No `any` (use `unknown` and narrow); no non-null `!` on values that
  can really be missing; `as` only after a check, with a comment if not obvious.
- `@ts-expect-error` with a reason over `@ts-ignore`, and only in tests.
- Response fields camelCase. Dates in API responses are ISO strings.
- Web code imports API types from `src/api/schemas.ts`; no duplicate hand-written types.

## 9. Testing patterns

```ts
// Integration: real app, fake provider, storage picked by TEST_BACKEND.
const provider = new FakeProvider();
provider.script = { chunks: ['Hi'], usage: { promptTokens: 5, completionTokens: 1 } };
const t = await makeTestApp(provider, { CLOUD_MODELS: 'allow' });
const a = await t.addUser('x@example.com');
const res = await t.app.inject({ method: 'POST', url: `/v1/conversations/${id}/messages`, headers: a.headers, payload: { content: 'hi' } });
```

- `test/helpers.ts` has `makeTestApp`, `FakeProvider` (`script.refuse` rejects at open),
  `parseSse`, `PHONE_IP`. Network rules: `inject({ remoteAddress })`.
- `*.int.test.ts` run on both backends; integration tests share one database
  (`fileParallelism: false`) and empty the tables: never point them at real data.
- Pure logic gets a unit test next to similar ones in `test/` (no database).
- Web logic: pure modules (`web/src/receipt.ts`) with tests in `web/src/*.test.ts`.
- Name tests by behaviour: `'a revoked phone gets 401 on its next request'`.

## 10. CLI specifics (`cli/`)

- Separate package with its own `package.json`, tests and typecheck; root `npm test` does
  not run them. Build before a global install picks up changes.
- Config precedence: env > active profile > legacy flat keys (`cli/src/config.ts`).
- Keys: hidden prompt or `--api-key-stdin`; never send a saved key to a different gateway
  URL; plain-language output with the fix.
- The CLI talks to older and newer gateways: parse responses leniently (unknown fields
  ignored, missing optional fields tolerated), as `parseReceipt` does.
