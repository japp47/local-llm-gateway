# Spec: privacy receipt

Status: built 2026-11-27 (branch `feat/privacy-receipt`); decisions below.
Comes right after phone access (`docs/research/usp.md`: "a privacy receipt is cheap and
visible"). Works for every wedge, so it doesn't wait for the wedge decision.

## Why
Every local AI tool says "private". Nobody shows it. The USP doc's first ingredient is
**proof of privacy, not a promise**: under every answer, a short receipt that says where the
answer was made, what was sent there, and who asked. For a CA it is something to show a
client ("your ITR never left this office"); later it is the base of the Trust & Privacy
Center (Phase 2) and of DPDP Act evidence (most business duties from 13 May 2027).

**User stories**
1. "Under each answer I see, at a glance, that it was made on this computer."
2. "If something would leave the computer, I see it before it happens, not after."
3. "I can open the receipt and see exactly what was sent: which messages, how many, from
   which device."
4. "I can copy the receipt and send it to a client or keep it with the file."
5. (Office) "I can see which phone or person asked." (The full log view is Phase 2.)

**Success measure**: in a 2-minute test, a non-technical person can answer "did this leave
my computer?" from the screen alone, and the answer is true in every case the tests cover.

## Research: what we can honestly prove
The receipt is only worth something if every sentence on it is checked by the code. What
the gateway knows for a fact, and what it doesn't:

| Claim | Can we prove it? | How |
| --- | --- | --- |
| The gateway sent the message only to Ollama | Yes | The gateway's only outbound connection for a chat is `OLLAMA_URL` (one `LLMProvider`); a test guards that nothing else is called |
| Ollama runs on this computer | Yes, from the address | `OLLAMA_URL` host is loopback (127.0.0.1, ::1, localhost), or `host.docker.internal` in server mode |
| The model runs on this computer, not Ollama's cloud | Yes, per model | Ollama **cloud models** (`:cloud` tag, e.g. `gemma4:cloud`) are proxied by the local Ollama to ollama.com. `/api/tags` marks them with `remote_host` / `remote_model` ("URL of the upstream Ollama host, if the model is remote") |
| Exactly which messages were sent | Yes | The context builder knows the messages it sent and the ones it dropped |
| Who asked | Yes | Auth gives the key (label) or the web session (device name) |
| Where the chat is stored | Yes | Storage backend: SQLite file on this computer, or the office server's Postgres |
| "0 internet requests" by the computer | **No** | Ollama itself goes online for updates (macOS/Windows) and model downloads; other apps too. We can't see that, so we never claim it |
| Ollama doesn't leak local prompts | Not by us | Ollama's FAQ: "Ollama runs locally. We don't see your prompts or data when you run locally." We cite it, we don't claim it |
| Ollama's cloud is switched off | Not from the API | `OLLAMA_NO_CLOUD=1` or `"disable_ollama_cloud": true` in `~/.ollama/server.json`; no endpoint reports it. We can read the file when Ollama is on this computer (best effort, doctor only) |

So the wording is about **this message**, not the whole computer: "Your message was
answered on this computer and not sent over the internet", never "0 internet requests".
(`docs/research/usp.md` used that phrase as an example; corrected there.)

**A real gap found by this research:** today a cloud model installed in Ollama shows up in
our model list and can be picked, and the answer would say "provider: ollama" while the
prompt went to ollama.com. The receipt would be wrong in exactly the case that matters.
This spec fixes that first.

Sources: docs.ollama.com/cloud and /cloud/models (`:cloud` names, inference on Ollama's
cloud), docs.ollama.com/api/tags (`remote_host`, `remote_model`), docs.ollama.com/faq
(disable cloud, automatic updates, privacy statement). Local check: Ollama 0.35.1,
`llama3.2:3b` has no remote fields.

## Design

### 1. Where it ran: three cases, decided by code
`classifyWhere(ollamaUrl, model)` (pure function):
- **this computer**: `OLLAMA_URL` host is loopback (or `host.docker.internal`) and the
  model has no `remote_host` and no `:cloud` / `-cloud` name.
- **your network**: `OLLAMA_URL` is a private address (10/8, 172.16/12, 192.168/16,
  100.64/10 Tailscale, `*.local`, `*.ts.net`) and the model is local to that Ollama.
  Receipt names the host ("Answered on gpu-box, a computer on your network").
- **internet**: the model is a cloud model, or `OLLAMA_URL` is a public address.

### 2. Cloud models: blocked unless allowed (fails closed)
- New setting `CLOUD_MODELS=block|allow`, default **block** (both modes).
- Blocked: cloud models don't appear in `/v1/models`, the auto-picker never picks one, and
  a request for one gets 403 `cloud_model_blocked`: "This model runs on Ollama's servers
  (ollama.com), not on this computer." Hint: "Pick a model on this computer, or allow
  cloud models with CLOUD_MODELS=allow."
- Allowed: they appear with a "cloud" tag, and their receipts say "Sent to ollama.com".
- Fits roadmap 2b (privacy modes, "Private never falls back to cloud"): block is the
  Private default; 2b later turns this into per-user modes.

### 3. The receipt (facts recorded per answer)
| Field | Example |
| --- | --- |
| where | `this_computer` / `your_network` / `internet` |
| host | `127.0.0.1` / `gpu-box.local` / `ollama.com` |
| provider, model, model digest | `ollama`, `llama3.2:3b`, `a80c4f17acd5…` (the exact model file, as Ollama's `/api/tags` reports it) |
| sent | 6 messages of this chat, 1,204 tokens; 2 older ones left out; nothing else (no other chats, no files) |
| asked from | "Android phone" (web session) / "CLI key: laptop" (API key) |
| saved | "in this computer's database" (SQLite) / "on the office server" (Postgres) |
| when, request id | for matching with logs |

Recorded in `generations` at answer time (a snapshot: later revoking a phone or renaming a
key doesn't change old receipts). New columns, both schemas: `location`, `endpoint_host`,
`model_digest`, `sent_messages`, `client_kind` (`key` | `session`), `client_name`.

### 4. Where it shows
- **Web page / phone**: one muted line under each answer: "🔒 On this computer ·
  llama3.2:3b". Tap to open the details (the table above in plain words) and a **Copy
  receipt** button (plain text, for an email or a client file). Internet: amber line "Sent
  to ollama.com · gemma4:cloud". Old answers without a record: no line.
- **CLI** (`llm chat`, `llm ask`): one dim line after the answer: "on this computer, not
  sent over the internet · llama3.2:3b · 6 messages sent". `llm show --json` includes the
  receipts.
- **API**: SSE `meta` gains `receipt`; assistant messages in `GET /v1/conversations/:id`
  gain `receipt` (null for old ones). Additive; documented in OpenAPI.
- **`llm doctor` / `GET /v1/doctor`**: a "privacy" check: "Ollama runs on this computer;
  no cloud models" (ok), "2 cloud models installed, blocked" (info), "cloud models allowed"
  (warn), "Ollama is on another computer" (info). When Ollama is local, also reads
  `~/.ollama/server.json` to say whether Ollama's cloud is switched off (best effort).

### Not in v1
- The Trust & Privacy Center (a log across all chats, "0 answers left this computer in 30
  days", export): Phase 2, built on these records.
- Tamper-evident receipts (hash chain or signature): useful as legal evidence; only if CAs
  ask for it.
- Per-document audit ("who asked about which client file"): with document search.
- Watching the computer's own network traffic: not ours to claim.

## Tasks
- **T1 Where it ran**: `classifyWhere` + unit tests (loopback, docker host, LAN, Tailscale,
  public, `:cloud`, `remote_host`); `/api/tags` reader keeps `remote_host` and `digest`.
- **T2 Cloud policy**: `CLOUD_MODELS` config; models list, picker and check exclude or
  refuse cloud models; `cloud_model_blocked` error with hint; tests with a fake tags list.
- **T3 Storage**: new `generations` columns, `npm run db:generate` (both), storage
  contract test (receipt round trip), migration upgrade test still passes.
- **T4 Service**: build the receipt when the provider stream opens (where, host, digest,
  client) and when the context is built (sent, dropped); save with the generation; send
  in `meta`.
- **T5 API**: `Receipt` schema, `meta.receipt`, `receipt` on transcript messages (join on
  `generations.message_id`), endpoints, `npm run openapi`, contract tests.
- **T6 Doctor**: privacy check.
- **T7 Web**: receipt line, details, Copy receipt; unit tests for the text.
- **T8 CLI**: dim line in chat and ask; `--json`.
- **T9 Ship**: e2e (real Ollama: receipt says this computer; FakeProvider cloud model is
  refused), README "How do I know it's private?", CHANGELOG 0.4.0, fix the USP wording.

## Analyze
- Every story is covered: at a glance (T7, T8), before it happens (T2: blocked by
  default), what was sent (T4, T7), copy (T7), who asked (T4).
- Every claim on the receipt comes from a fact in code (table above); nothing says more
  than the code checks. The one assumption (Ollama doesn't leak local prompts) is quoted as
  Ollama's statement, not ours.
- Project rules: zod at every boundary, contract tests, both backends, no new
  infrastructure, plain-language errors with a hint. Phase 2b's "meta reports which provider
  actually answered" is satisfied and extended.
- Both modes: same code; "saved" differs (SQLite file vs office server).
- Risk: a loopback `OLLAMA_URL` that is really a tunnel (e.g. `ssh -L 11434:remote:11434`)
  would look local. Rare, documented as a known limit.
- Risk: Ollama renames the cloud fields. Mitigation: both the name rule and the field
  rule, and a unit test on a recorded `/api/tags` sample.

## Done when
- A local answer shows "On this computer" on the page, the phone and the CLI, with details
  and Copy receipt; the stored receipt is returned for old messages.
- A cloud model is absent from the model list and refused by default; with
  `CLOUD_MODELS=allow` its answer says "Sent to ollama.com".
- `llm doctor` reports the privacy check.
- All suites (both backends), pack smoke and e2e pass.

## Decisions (owner, 2026-11-27)
1. Cloud models: **blocked by default**; `CLOUD_MODELS=allow` turns them on.
2. Visibility: **a line under every answer**, tap for the details.
3. **Copy receipt in v1.**

## Build notes (2026-11-27)
- Wording depends on who reads: "this computer" on the computer itself, "your computer" on
  a phone, "the assistant's server" in server mode (the page checks its own address; the CLI
  checks whether its gateway is on loopback).
- Copy receipt falls back to select-and-copy on the phone: `navigator.clipboard` exists only
  on secure pages, and the Wi-Fi path is plain HTTP.
- Found while testing: Node's fetch cancels the body of a garbage-collected Response, and a
  cancelled body just ends. The Ollama provider kept only the body, so a garbage collection
  could cut an answer and save it as complete. Fixed (the provider keeps the Response);
  `test/ollama-stream-gc.test.ts` forces a collection mid-answer.
