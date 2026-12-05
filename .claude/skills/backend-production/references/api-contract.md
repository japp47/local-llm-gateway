# Contracts: REST, SSE, CLI, package

Read when changing a route, a request or response shape, an error code, an SSE event, CLI
output or flags, or what the npm package ships. Anything another program or person relies
on is a contract. Here the consumers are: the `llm` CLI (possibly an **older** version), the
web page (possibly still open from **before** an upgrade, on a phone), scripts people wrote
against the API, `scripts/e2e.sh`, `scripts/pack-smoke.sh`, and `docs/openapi.json`.

## Contents
1. Where contracts are defined
2. Compatible vs breaking changes
3. The SSE stream
4. Errors
5. Auth surfaces (keys, cookies, network)
6. CLI contract
7. npm package contract
8. Versioning and the CHANGELOG

---

## 1. Where contracts are defined

- Shapes: `src/api/schemas.ts` (zod; responses are **strict** objects, so an extra field the
  schema doesn't declare is an error in tests). Endpoints: `src/api/endpoints.ts`.
- OpenAPI 3.1: built by `src/api/openapi.ts`, served at `/openapi.json`, committed as
  `docs/openapi.json`. After any change: `npm run openapi`.
- `test/contract.int.test.ts` checks real responses against the document and that every
  registered route is documented. It fails on a stale file.
- Response fields are camelCase. Web types are imported from `schemas.ts`.

## 2. Compatible vs breaking changes

**Compatible (do these):**
- New endpoint (documented in both files).
- New optional request field whose default keeps today's behaviour.
- New response field (clients here ignore unknown fields; the CLI parses leniently).
- New nullable field where `null` means "not recorded" (as `receipt` on old messages).
- New error `code` for a case that previously returned a generic error, if the status stays.

**Breaking (avoid; if unavoidable, call it out, bump the minor version pre-1.0, CHANGELOG):**
- Removing or renaming a field, endpoint, query param or flag.
- Changing a field's type, meaning, units or nullability.
- Making an optional request field required; tightening validation.
- Changing a status code or an error `code` that clients branch on.
- Changing paging (cursor format is opaque, but `nextCursor`/`nextAfter` semantics are not),
  default order, or default page size.
- Changing who may call an endpoint (key vs cookie vs local-only vs network).
- A GET that writes, or a POST that now has a new side effect.

How to check: diff `docs/openapi.json` before and after (`git diff docs/openapi.json`);
every removed or changed line needs a reason in the report.

## 3. The SSE stream

`POST /v1/conversations/:id/messages` streams:

```
start → delta* → meta → done        (success)
start → delta* → error              (failure after the stream began)
```

- `meta` carries provider, model, token counts, timings, `contextUsed`, `contextBudget`,
  `droppedMessages`, `receipt`. Add fields; don't rename or remove.
- Errors before the stream opens are plain HTTP errors and save nothing. After the reply
  started, an `error` event with `{ code, message, hint? }`.
- The CLI (`cli/src/api/stream.ts`) and the web page both parse this; check both when
  touching events.

## 4. Errors

`{ error: { code, message, hint?, request_id } }` everywhere, including 404 for unknown
URLs. `code`: stable, snake_case, for programs. `message`: plain language for people.
`hint`: what to do, optional. Zod failures are 400 `invalid_request`. Never put stack traces,
SQL, file paths or keys in an error.

## 5. Auth surfaces

- Bearer API key (CLI, scripts) or the web session cookie (`llmgw_session`, HttpOnly,
  SameSite=Strict). Revoked keys and revoked sessions get 401.
- Cookie requests: Host must be loopback or allowed (`WEB_HOSTS`, detected LAN names);
  state-changing cookie requests also pass the Origin check (`plugins/web-guard.ts`).
- From the network in single-user mode only `/`, `/assets/*`, `/web/session`, `/v1/*`,
  `/healthz` are reachable (guard in `app.ts`). Adding a route: decide and test whether it
  is reachable from a phone.
- Pairing codes and removing other devices: API key or a local session on this computer only.

## 6. CLI contract

- Commands, flags and exit codes are used in people's scripts. Add flags; don't repurpose.
- Output that people read stays plain language; output meant for programs (`--json` if
  present) stays stable.
- The CLI must keep working against a gateway one version older or newer: unknown response
  fields ignored, missing new fields tolerated, a 404 on a new endpoint explained in words.
- Never send a saved key to a gateway URL it wasn't saved for.

## 7. npm package contract

- The root package ships the gateway and `llm` (`bin`: `llm`, `llm-gateway`,
  `local-llm-gateway`; `files` allow-list; `prepack` builds both).
- A new runtime file the gateway reads (migrations, web assets, scripts) must be inside
  `files`, or the installed package breaks while the repo works. `npm run pack:smoke` catches
  it: run it when packaging, build, or file locations change.
- Never `npm publish` (the owner does).

## 8. Versioning and the CHANGELOG

- Pre-1.0: minor bump for features or breaking changes, patch for fixes.
- Every user-visible change gets a CHANGELOG line under the unreleased version, in plain
  words (what people notice, not the implementation).
- README sections that describe changed behaviour are updated in the same change.
