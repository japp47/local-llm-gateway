# Local LLM Gateway

A local AI server for [Ollama](https://ollama.com) that shows its work.

Chat in your browser, your phone or the terminal, with answers made by Ollama on your own
computer. Every answer comes with a **receipt** of where it ran and what was sent. Your chats
are **backed up and restorable**. And when something is wrong, `llm doctor` tells you what
and how to fix it, even when nothing is running.

![The chat page: an answer from llama3.2:3b with its privacy receipt opened, showing it was answered on this computer, the exact model file, that only this question was sent, which key asked, and where it is saved.](https://raw.githubusercontent.com/japp47/local-llm-gateway/main/docs/images/receipt.png)

Free and open source ([MIT](https://github.com/japp47/local-llm-gateway/blob/main/LICENSE)).
macOS first; Linux should work.

## Is this for you?

**Yes, if** you run Ollama and want to *check* what your assistant did, not take it on
trust:

- **A receipt under every answer:** where it was made, the exact model file, which earlier
  messages were sent with it, which device or key asked, and where it is saved.
- **Backups that are checked:** `llm backup` writes a verified copy; `llm restore` puts it
  back and moves your current chats aside instead of deleting them.
- **`llm doctor`:** checks Ollama, the model and whether it fits your memory, the database,
  your key and privacy settings, and says how to fix each problem. It works with the
  assistant stopped.
- **A tested API:** an OpenAPI 3.1 contract that the test suite checks against real
  responses, so other programs can rely on it.

**No, if** you want chat over your documents, team logins (SSO), voice, plugins, or a
double-click desktop installer. [Open WebUI](https://github.com/open-webui/open-webui),
[AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) and
[LM Studio](https://lmstudio.ai) do those well; this project doesn't try to.

## Quick start

You need **Node.js 22 or newer** and **Ollama**. No Docker, no database to set up.

```bash
# 1. Start Ollama: open the Ollama app (or run `ollama serve` in its own window)

# 2. Install and start the assistant
npm install -g local-llm-gateway
llm start
```

On first start it creates its data folder, picks a model that fits your computer's memory,
and makes a key for the terminal app. If no model is downloaded yet, it tells you which one
to get, for example `ollama pull qwen3:8b`. `llm start` keeps running; Ctrl+C stops it.

```bash
# 3. In a second window: chat in your browser...
llm open
# ...or in the terminal
llm chat "hello"
```

`llm open` opens the chat page at `http://localhost:3000`, already signed in. No key to
copy: `llm` finds the one the assistant made. Something not working? Run `llm doctor`.

To try it without installing: `npx local-llm-gateway` starts the assistant, and
`npx -p local-llm-gateway llm chat "hello"` chats from a second window.

## Everyday commands

| Command | What it does |
| --- | --- |
| `llm open` | Chat in your browser (opens already signed in) |
| `llm chat` | Talk in the terminal. `llm chat "question"` asks once |
| `llm ls`, `llm show <id>`, `llm resume <id>` | Your conversations |
| `llm fork <id>` | Try another way from an earlier answer |
| `llm models` | Downloaded models; `*` marks the one in use |
| `llm doctor` | What is wrong, and how to fix it |
| `llm backup`, `llm restore <file>` | Save a copy of all conversations, and put one back |
| `llm stats` | Speed and token use |
| `llm phone`, `llm devices` | Connect a phone by QR code; see and remove signed-in devices |

## The privacy receipt

Under every answer is one line, for example `On this computer · llama3.2:3b`, with an icon
for where the answer was made (this computer, your home network, or the internet). Open it to
see where the answer was made, which model file, what was sent (this question and earlier
messages from the same chat, nothing else), which device asked, and where it is saved.
**Copy receipt** gives the same as text. `llm chat` prints it after each answer, and the API
returns it with every message.

The chat page itself loads nothing from the internet: its fonts (Literata and Atkinson
Hyperlegible Next, under the SIL Open Font License 1.1) are bundled and served by the
assistant, and a test checks the built page for outside addresses.

The receipt only states what the assistant checked itself. Ollama's cloud models (names
ending in `:cloud`) send your message to ollama.com, so they are **blocked** unless you start
the assistant with `CLOUD_MODELS=allow`; their receipts then say so.

## Use it from your phone

No app: the phone opens the same chat page in its browser.

```bash
llm start --phone     # also lets phones on this Wi-Fi connect
llm phone             # shows a QR code to scan (works once, for 5 minutes)
```

- **Same Wi-Fi:** not encrypted, so only on a network you trust.
- **Anywhere, encrypted:** install [Tailscale](https://tailscale.com) on both, then run
  `tailscale serve --bg 3000`; `llm phone` uses the Tailscale address.
- **Lost a phone?** `llm devices revoke <id>` signs it out at once. A phone can never pair
  other phones. The computer has to be awake and running the assistant.

## Where your data is

One folder: `~/Library/Application Support/llm-gateway` on macOS
(`~/.local/share/llm-gateway` on Linux). Set `DATA_DIR` to use another.

- `gateway.db`: your conversations (SQLite)
- `backups/`: what `llm backup` writes
- `local-credentials.json`: the key the terminal app uses (only you can read it)

To restore: stop the assistant (Ctrl+C), then `llm restore <file>`. Your current
conversations are moved to `backups/before-restore-<time>.db`, never deleted.

## Server mode (a household or a team)

The same assistant on Postgres and Redis, for several people with their own keys.

```bash
git clone https://github.com/japp47/local-llm-gateway.git && cd local-llm-gateway
npm ci && npm run build
docker compose up -d postgres redis
cp .env.example .env              # sets DATABASE_URL and REDIS_URL: that switches to server mode
npm run db:migrate
npm run key:create -- you@example.com   # prints a key once
npm start
llm profile add home                    # `llm` from the Quick start; paste the key when asked
```

The mode is chosen only by configuration: `DATABASE_URL` set means server mode, otherwise
single-user mode. Back up a server with Postgres tools (`llm backup` shows the command).

## Known limits

- **How much of a chat the model keeps in mind** is `MODEL_CONTEXT_TOKENS` (default 4096
  tokens). The assistant sends that size to Ollama with every answer, so the model is loaded
  with exactly the room the assistant plans for; older messages that don't fit are left out,
  and the receipt says how many. `llm doctor` warns when a size needs more memory than your
  computer can spare, and names one that fits.
- **Sharing a model with other apps:** if another app (the Ollama app, `ollama run`,
  Open WebUI, or this assistant's own OpenAI-compatible `/v1/chat/completions`, which passes
  requests to Ollama unchanged) uses the same model with a different size, Ollama reloads it
  when you switch back. The next answer starts later; about 1.3 s for `llama3.2:3b` on a MacBook Air M4,
  longer for bigger models.

## For developers

- API: `http://localhost:3000/openapi.json` (OpenAPI 3.1). Errors are
  `{ error: { code, message, hint? } }`; streaming answers are Server-Sent Events
  (`start`, `delta`, `meta`, `done`, or `error`).
- `npm run dev:single` (single-user, no Docker) or `npm run dev` (server mode with `.env`).
- Tests: `npm test`, `npm run test:int:sqlite` (no services), `npm run test:int` (Postgres
  and Redis), `bash scripts/e2e.sh` (end to end, against real Ollama).
- How local LLMs work, and why the gateway is built this way (tokens, prefill and decode,
  KV cache, memory, queueing):
  [docs/how-local-llms-work.md](https://github.com/japp47/local-llm-gateway/blob/main/docs/how-local-llms-work.md).
- Roadmap: [docs/product-roadmap-3.md](https://github.com/japp47/local-llm-gateway/blob/main/docs/product-roadmap-3.md).

## Contributing, security, changes

- [CONTRIBUTING.md](https://github.com/japp47/local-llm-gateway/blob/main/CONTRIBUTING.md): what's in scope, how to set up, how changes are tested.
- [SECURITY.md](https://github.com/japp47/local-llm-gateway/blob/main/SECURITY.md): report a vulnerability privately, not in an issue.
- [CHANGELOG.md](https://github.com/japp47/local-llm-gateway/blob/main/CHANGELOG.md): what changed in each version.

This is a one-person project, maintained on a best-effort basis.
