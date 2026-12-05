# Local LLM Gateway

A private AI assistant that runs on your own computer. Your conversations never leave it.

It is a small server (TypeScript, Fastify) in front of [Ollama](https://ollama.com), plus a
terminal app, `llm`. It keeps your conversation history, picks a model that fits your
computer's memory, explains problems in plain words, and backs up your chats.

## Quick start (your own computer)

You need **Node.js 22 or newer** and **Ollama**. No Docker, no database to set up.

```bash
# 1. Start Ollama: open the Ollama app (or run `ollama serve` in its own window)

# 2. Install and start the assistant
npm install -g local-llm-gateway
llm start
```

On first start it creates its data folder, picks a model for your memory size, and makes
a key for the terminal app. If no model is downloaded yet, the log tells you which one to
get, for example `ollama pull qwen3:8b`. `llm start` keeps running in that window; Ctrl+C
stops it.

```bash
# 3. In a second window: chat in your browser...
llm open
# ...or in the terminal
llm chat "hello"
```

`llm open` opens the chat page at `http://localhost:3000`, already signed in. Only your
browser on this computer can use that sign-in: other websites can't.

To try it without installing: `npx local-llm-gateway` starts the assistant, and
`npx -p local-llm-gateway llm chat "hello"` chats from a second window.

No key to copy: `llm` finds the one the assistant made. If anything doesn't work:

```bash
llm doctor
```

It checks Ollama, the model, the assistant, your key and the database, and says how to
fix whatever is wrong.

### Everyday commands

| Command | What it does |
| --- | --- |
| `llm open` | Chat in your browser (opens already signed in) |
| `llm chat` | Talk in the terminal. `llm chat "question"` asks once |
| `llm ls`, `llm show <id>`, `llm resume <id>` | Your conversations |
| `llm fork <id>` | Try another way from an earlier answer |
| `llm models` | Downloaded models; `*` marks the one in use |
| `llm doctor` | What is wrong, and how to fix it |
| `llm backup` | Save a copy of all conversations |
| `llm restore <file>` | How to put a backup back |
| `llm stats` | Speed and token use |
| `llm phone` | Connect a phone: shows a QR code to scan |
| `llm devices` | Signed-in browsers and phones; `llm devices revoke <id>` removes one |

### Use it from your phone

No app needed: the phone opens the same chat page in its browser, and your conversations
are the same on both.

```bash
llm start --phone     # also lets phones on this Wi-Fi connect
llm phone             # shows a QR code: scan it with the phone's camera (works once, 5 minutes)
llm phone --browser   # the same QR code on a web page, if the terminal one won't scan
```

- **Same Wi-Fi** (at home): the connection is not encrypted, so use it only on a Wi-Fi you
  trust. Guest and many office networks block devices from reaching each other.
- **Anywhere, encrypted**: install [Tailscale](https://tailscale.com) on the computer and the
  phone, then run `tailscale serve --bg 3000`. `llm phone` then uses the Tailscale address.
  The assistant itself never opens a port on your network.
- **Lost a phone, or someone left?** `llm devices revoke <id>`, or **Phones & devices** in the
  page on the computer. It is signed out at once. A phone can never pair other phones.
- The computer has to be awake and running the assistant.

### How do I know it's private?

Every answer shows a **privacy receipt**: one line under it, e.g. "🔒 On this computer ·
llama3.2:3b". Tap it to see where the answer was made, which model file, what was sent
(this question and earlier messages from the same chat, nothing else), which device asked,
and where it is saved. **Copy receipt** gives you the same as text, for an email or a
client's file. `llm chat` prints the same line after each answer.

The receipt only states what the assistant checked itself, about that message. Ollama's
"cloud models" (names ending in `:cloud`) would send your message to ollama.com, so they are
**blocked** unless you start the assistant with `CLOUD_MODELS=allow`; their receipts then
say "Sent to ollama.com". `llm doctor` shows a privacy check too.

### Where your data is

Everything is in one folder: `~/Library/Application Support/llm-gateway` on macOS
(`~/.local/share/llm-gateway` on Linux). Set `DATA_DIR` to use another one.

- `gateway.db`: your conversations (SQLite)
- `backups/`: what `llm backup` writes
- `local-credentials.json`: the key the terminal app uses (only you can read it)

To restore a backup, stop the assistant (Ctrl+C), then run `npm run restore -- <file>`. Your
current conversations are moved to `backups/before-restore-<time>.db`, never deleted.

## Server mode (a household or a team)

The same assistant, with Postgres and Redis, for several people with their own keys.

```bash
docker compose up -d postgres redis
cp .env.example .env              # sets DATABASE_URL and REDIS_URL: that switches to server mode
npm run db:migrate
npm run key:create -- you@example.com   # prints a key once
npm start
llm profile add home                    # paste the key when asked
llm chat "hello"
```

The mode is chosen only by configuration: `DATABASE_URL` set means server mode, otherwise
single-user mode. Back up a server with Postgres tools (`llm backup` shows the command).

## For developers

- API: `http://localhost:3000/openapi.json` (OpenAPI 3.1, also in `docs/openapi.json`).
  Every error is `{ error: { code, message, hint?, request_id } }`.
- `npm run dev` (server mode with `.env`) or `npm run dev:single` (single-user, no Docker).
- Tests: `npm test`, `npm run test:int` (Postgres and Redis from Docker),
  `npm run test:int:sqlite` (no services), `bash scripts/e2e.sh` (everything, against real Ollama).
- Plan and roadmap: `docs/product-roadmap-3.md`, `docs/phase-1a-plan.md`.

The rest of this README explains how local LLMs work and why the gateway is built the way
it is: tokens, prefill and decode, memory, queueing, metrics.

---

## 1. What this project actually does

The simplest way to understand the project is:

```text
Client (curl / Postman / application)
            |
            v
     Fastify Gateway :3000
            |
     +------+------+----------------+
     |      |      |                |
    Auth  Rate   Queue          Validation
         Limit  / Semaphore
            |
            v
       Ollama :11434
            |
            v
      Llama 3.2 3B
            |
            v
      Apple M4 GPU
```

Ollama is the **local model server**. The Fastify application is the **gateway you built around the model**.

That distinction matters:

```text
ollama run llama3.2:3b
```

means:

> I want to use the model.

Whereas:

```text
POST /v1/chat/completions
```

through this project means:

> I want my backend application to use and control the model.

---

# 2. Before running anything: understand the LLM

This section is intentionally written in simple language first, followed by the technical details. Understanding these concepts makes the rest of the project much easier to reason about.

## 2.1 What does 3B / 8B mean?

`3B`, `8B`, `14B`, etc. refer to the approximate number of **parameters** in the model.

They do **not** mean tokens.

A parameter is a learned numerical value inside the neural network.

For example:

```text
Llama 3.2 3B
       |
       +--> roughly 3 billion learned parameters
```

An 8B model similarly has roughly 8 billion parameters.

A useful mental model is:

```text
Parameters = the learned model weights
Tokens     = the pieces of text processed by the model
```

They are different things.

---

## 2.2 What is a token?

A token is a small piece of text produced by the model's tokenizer.

A token is not always equal to a word. Depending on the tokenizer, a token can be a whole word, part of a word, punctuation, or another small piece of text.

The high-level flow is:

```text
Your text
   |
   v
Tokenizer
   |
   v
Token IDs
   |
   v
LLM
   |
   v
Next-token probabilities
   |
   v
Generated tokens
   |
   v
Text
```

For a request, it helps to separate tokens into:

### Input tokens

Tokens you send to the model.

This can include:

```text
system instructions
conversation history
current user message
retrieved documents
tool results
```

### Output tokens

Tokens generated by the model.

### Total tokens

A simple usage view is:

```text
input tokens + output tokens = total token usage
```

With a local model there is no per-token API bill. Instead, token processing consumes your Mac's time, memory, bandwidth, battery, and power.

---

# 3. Parameters vs tokens vs context

These three terms are easy to mix up.

| Term | Meaning |
|---|---|
| Parameters | Learned numbers in the model |
| Token | A unit of text processed/generated |
| Context window | The amount of tokenized information the model can consider for a request |
| Input tokens | Tokens sent into the request |
| Output tokens | Tokens generated in the response |
| KV cache | Runtime memory used to keep attention state for processed context |

Think of it as:

```text
Model weights
    = the model itself

Tokens
    = the text going through the model

Context window
    = how much text can be considered at once
```

---

# 4. What actually happens when you ask a question?

Suppose you ask:

```text
Explain Redis caching in simple terms.
```

The model does not directly operate on the raw sentence. The request is tokenized and processed by the neural network.

A simplified view is:

```text
"Explain Redis caching..."
          |
          v
       Tokenizer
          |
          v
   [token1, token2, ...]
          |
          v
 Transformer layers
          |
          v
 Predict next token
          |
          v
 Predict next token
          |
          v
 Predict next token
          |
         ...
          |
          v
       Response
```

The important part is that generation happens **one token at a time**.

That is why streaming works: the gateway can forward chunks as the model produces them.

---

# 5. Quantization: why a large model can fit on a laptop

A model's parameters can be stored at different numerical precisions.

Very roughly:

```text
FP32  -> about 4 bytes per parameter
FP16  -> about 2 bytes per parameter
Q8    -> about 1 byte per parameter
Q4    -> about 0.5 byte per parameter
```

Real model files contain additional data and quantization overhead, so these are useful estimates rather than exact file sizes.

For an 8B model, a rough mental calculation is:

```text
8 billion parameters
x ~0.5 byte
------------------
~4 GB
```

A packaged Q4 model will normally be somewhat larger than that.

The trade-off is:

```text
More precision
    |
    +--> more memory
    +--> larger model
    +--> potentially better quality

Less precision / quantization
    |
    +--> less memory
    +--> smaller model
    +--> generally faster / easier to run locally
    +--> some quality loss
```

For a 16 GB Mac, Q4 models are a practical starting point for larger local models.

---

# 6. Why your M4 Mac is good for local LLMs

The Mac used for this project has **unified memory**.

Instead of thinking about separate CPU RAM and GPU VRAM, think about one shared pool:

```text
             16 GB Unified Memory
                    |
          +---------+---------+
          |                   |
         CPU                 GPU
```

That memory is shared with the rest of the operating system and applications.

So the model is competing for memory with things such as:

```text
macOS
VS Code
Chrome
Docker Desktop
Redis
Prometheus
Ollama
LLM weights
KV cache
```

This is why a model that is technically small enough to fit can still make the machine uncomfortable.

---

# 7. Why memory bandwidth matters

The M4 has roughly **120 GB/s memory bandwidth**.

For LLM decode, the chip repeatedly needs to move the model weights through memory. A useful intuition is:

```text
higher memory bandwidth
        +
smaller model
        =
usually higher generation speed
```

A simplified mental formula is:

```text
Decode speed ~ memory bandwidth / model size
```

It is not an exact benchmark equation, but it explains why quantized and smaller models can generate tokens faster.

The practical metric you will measure is:

```text
tokens / second
```

---

# 8. Prefill vs decode

This project measures two different parts of an LLM request.

## Prefill

The model processes the input prompt and existing context.

This is closely related to:

```text
TTFT = Time To First Token
```

If your prompt is large, prefill can take longer.

## Decode

The model generates the answer one token at a time.

This is where you usually watch:

```text
tok/s = generated tokens per second
```

So:

```text
Request
  |
  +--> Prefill ------> first token
  |                    |
  |                    +--> TTFT
  |
  +--> Decode -------> remaining tokens
                       |
                       +--> tokens/sec
```

This distinction is important when benchmarking.

---

# 9. KV cache: the hidden memory cost

Model weights are not the only thing using memory.

During generation, the transformer keeps attention information for tokens it has already processed. This is called the **KV cache** (Key/Value cache).

Conceptually:

```text
Token 1  -> KV information
Token 2  -> KV information
Token 3  -> KV information
Token 4  -> KV information
   ...
Token N  -> KV information
```

As the active context gets larger:

```text
more tokens
    |
    v
larger KV cache
    |
    v
more memory used
```

This is why context length can become the silent memory killer on a 16 GB machine.

Start with a smaller context such as:

```text
num_ctx = 4096
```

and increase it deliberately while watching memory pressure.

---

# 10. Why long conversations matter

Suppose a conversation contains:

```text
system prompt         200 tokens
turn 1                500 tokens
turn 2                700 tokens
turn 3                600 tokens
current question      300 tokens
--------------------------------
total                 2300 tokens
```

If the context limit is 4096, you still need room for the model's answer and runtime overhead.

Once the conversation grows too large, your service must decide what to do:

```text
keep recent messages
truncate older messages
summarize older messages
reduce retrieved documents
reduce tool output
```

The current project intentionally starts simple. Later versions can add an intelligent context builder.

---

# 11. Context length is not a token bank

If a model has a context window of 4096 tokens, that does **not** mean:

> You permanently have 4096 tokens and they get used up forever.

Context is per active request/conversation state.

For example:

```text
Request A -> 2000 tokens
Request B -> 1500 tokens
Request C -> 3000 tokens
```

does not permanently consume 6500 tokens from your machine.

The memory impact comes from the active requests and their runtime state.

---

# 12. Concurrency multiplies memory pressure

One request:

```text
1 model generation
1 context
1 KV cache
```

Four simultaneous requests:

```text
4 generations
4 active contexts
4 KV caches
```

This is why this project deliberately starts with:

```text
OLLAMA_NUM_PARALLEL=1
MAX_CONCURRENCY=1
MAX_QUEUE=2
```

The semaphore protects the laptop from being overwhelmed.

The mental model is:

```text
                 Incoming requests
                         |
               +---------+---------+
               |                   |
            RUNNING              QUEUE
               |                   |
               |             +-----+-----+
               |             |           |
             1 slot        wait         wait
               |
             Ollama
               |
          local LLM
```

When the queue is full, the gateway rejects additional work instead of allowing unlimited pressure to build.

---

# 13. Why the project uses a gateway at all

You can absolutely talk directly to Ollama:

```bash
ollama run llama3.2:3b
```

You can also send an HTTP request directly to Ollama on:

```text
http://127.0.0.1:11434
```

That is useful when you simply want to use the model.

This project adds another layer because a real application needs concerns that are bigger than the model itself:

```text
Authentication
Rate limiting
Input validation
Concurrency control
Queueing / backpressure
Timeouts
Cancellation
Streaming
Metrics
Model allowlisting
```

So:

```text
Direct Ollama

Client -> Ollama -> Model
```

versus this project:

```text
Client
  -> Fastify Gateway
      -> Auth
      -> Rate limit
      -> Validation
      -> Queue / Semaphore
      -> Ollama
          -> Model
```

The gateway is the system you are learning to engineer.

---

# 14. What "local" means here

When you use the local Ollama model, the basic request path is:

```text
Your application
     |
     v
127.0.0.1:3000
     |
     v
127.0.0.1:11434
     |
     v
Local model
     |
     v
M4
```

No external model API is required for the local inference path.

The model files stay on the machine, and inference happens on the machine.

For a strictly local setup, keep Ollama bound to localhost rather than exposing it publicly without an authenticated gateway.

---

# 15. Current repository architecture

```text
local-llm-gateway/
├── src/
│   ├── server.ts
│   ├── app.ts
│   ├── config.ts
│   ├── lib/
│   │   ├── semaphore.ts
│   │   ├── limiter.ts
│   │   └── ollama.ts
│   ├── plugins/
│   │   ├── auth.ts
│   │   └── metrics.ts
│   └── routes/
│       ├── chat.ts
│       └── health.ts
├── test/
│   └── semaphore.test.ts
├── scripts/
│   └── bench.ts
├── Modelfiles/
│   └── backend-mentor.Modelfile
├── docker-compose.yml
├── Dockerfile
├── prometheus.yml
├── .env.example
├── .gitignore
├── package.json
└── tsconfig.json
```

### What each area does

`src/server.ts`

Starts Fastify and handles graceful shutdown.

`src/app.ts`

Creates the Fastify application and registers plugins/routes.

`src/config.ts`

Reads and validates environment configuration.

`src/lib/semaphore.ts`

Provides concurrency control and a bounded queue.

`src/lib/limiter.ts`

Creates the application's semaphore using configured limits.

`src/lib/ollama.ts`

Checks whether Ollama is reachable.

`src/plugins/auth.ts`

Checks the Bearer API key.

`src/plugins/metrics.ts`

Defines Prometheus metrics.

`src/routes/chat.ts`

The core `/v1/chat/completions` implementation. It validates input, checks the model allowlist, acquires a concurrency slot, calls Ollama, streams responses, records token usage, and releases the slot safely.

`src/routes/health.ts`

Exposes health, readiness, and metrics endpoints.

`test/semaphore.test.ts`

Unit tests for queue/concurrency behavior.

`scripts/bench.ts`

Benchmarks TTFT, tokens/sec, total latency, and rejection behavior under concurrency.

`Modelfiles/`

Contains custom Ollama model configurations.

---

# 16. Prerequisites

Recommended:

- Apple Silicon Mac
- 16 GB unified memory or more
- macOS
- Node.js 20.6+ (Node 22 is also fine)
- Ollama
- Docker Desktop
- Homebrew

Install the tools:

```bash
brew install node ollama redis
brew install --cask docker
```

The Redis package is only needed for the Redis CLI; Redis itself runs in Docker in this project.

Check:

```bash
node -v
ollama -v
docker -v
```

---

# 17. Clone and install the project

```bash
git clone <your-repository-url>
cd local-llm-gateway
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

Example:

```env
HOST=127.0.0.1
PORT=3000
OLLAMA_URL=http://127.0.0.1:11434
REDIS_URL=redis://127.0.0.1:6379
API_KEYS=dev-key-123
ALLOWED_MODELS=llama3.2:3b,backend-mentor
MAX_CONCURRENCY=1
MAX_QUEUE=2
RATE_LIMIT_MAX=20
RATE_LIMIT_WINDOW=1 minute
REQUEST_TIMEOUT_MS=120000
```

---

# 18. Start Ollama locally

For this 16 GB Mac, start conservatively:

```bash
OLLAMA_NUM_PARALLEL=1 \
OLLAMA_MAX_LOADED_MODELS=1 \
OLLAMA_KEEP_ALIVE=10m \
OLLAMA_FLASH_ATTENTION=1 \
ollama serve
```

Keep this terminal open.

The server should be available at:

```text
http://127.0.0.1:11434
```

---

# 19. Download the model

Open another terminal:

```bash
ollama pull llama3.2:3b
```

Check the available models:

```bash
ollama list
```

Run the model directly for a baseline test:

```bash
ollama run llama3.2:3b --verbose
```

Ask a question, then note the reported generation speed.

Also check:

```bash
ollama ps
```

Pay attention to the processor split. Ideally the model is using the GPU rather than spilling heavily into CPU memory.

---

# 20. Start Redis and Prometheus

From the repository root:

```bash
docker compose up -d redis prometheus
```

Check:

```bash
docker compose ps
```

---

# 21. Create the custom model

The included Modelfile is:

```text
FROM llama3.2:3b
PARAMETER temperature 0.2
PARAMETER num_ctx 4096
SYSTEM """You are a senior backend engineer. Be concise, show TypeScript code, mention trade-offs."""
```

Create it:

```bash
ollama create backend-mentor -f Modelfiles/backend-mentor.Modelfile
```

Check:

```bash
ollama list
```

You can now run:

```bash
ollama run backend-mentor
```

---

# 22. Start the Fastify gateway

In another terminal:

```bash
npm run dev
```

The gateway listens on:

```text
http://127.0.0.1:3000
```

Your final local path is:

```text
Client
  -> Fastify :3000
      -> Ollama :11434
          -> Llama 3.2 3B
```

---

# 23. Verify every layer

## Health check

```bash
curl -s http://127.0.0.1:3000/healthz
```

Expected idea:

```json
{"ok":true}
```

## Readiness check

```bash
curl -s http://127.0.0.1:3000/readyz
```

This verifies that the gateway can reach Ollama.

## Authentication test

This should fail with HTTP 401:

```bash
curl -s -i http://127.0.0.1:3000/v1/chat/completions \
  -H 'content-type: application/json' \
  -d '{}'
```

---

# 24. Send your first request through YOUR gateway

Set:

```bash
KEY=dev-key-123
```

Then:

```bash
curl -s http://127.0.0.1:3000/v1/chat/completions \
  -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d '{
    "model":"llama3.2:3b",
    "messages":[
      {
        "role":"user",
        "content":"Explain idempotency in two sentences."
      }
    ]
  }'
```

The important thing is the URL:

```text
localhost:3000
```

You are testing **your gateway**, not directly Ollama.

---

# 25. Streaming

LLM applications normally stream because users should not have to wait for the entire answer before seeing anything.

Test streaming with:

```bash
curl -N http://127.0.0.1:3000/v1/chat/completions \
  -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d '{
    "model":"llama3.2:3b",
    "stream":true,
    "messages":[
      {
        "role":"user",
        "content":"Write a short explanation of database queues."
      }
    ]
  }'
```

`-N` tells curl not to buffer the output, so you can see streamed chunks as they arrive.

---

# 26. Postman

You do not need Postman for the application itself, but it is useful while learning and testing your API.

Create:

```text
POST http://127.0.0.1:3000/v1/chat/completions
```

Headers:

```text
Authorization: Bearer dev-key-123
Content-Type: application/json
```

Body -> raw -> JSON:

```json
{
  "model": "llama3.2:3b",
  "messages": [
    {
      "role": "user",
      "content": "Explain Redis caching to me."
    }
  ]
}
```

Yes, an HTTP API request needs request data. Postman and curl are simply two different clients for the same HTTP API.

You do **not**, however, have to use Postman or curl for everyday chatting.

For simple CLI chatting, use:

```bash
ollama run llama3.2:3b
```

That gives you an interactive prompt.

---

# 27. Direct Ollama vs this gateway

### Direct CLI

```text
ollama run llama3.2:3b
```

Best for:

- quick experimentation
- normal interactive chat
- checking that the model works

### Direct Ollama HTTP API

```text
localhost:11434
```

Best for:

- calling Ollama from your own program
- learning the model server API
- simple local integrations

### This project

```text
localhost:3000/v1/chat/completions
```

Best for:

- API authentication
- multi-client applications
- rate limits
- queues
- concurrency control
- metrics
- timeouts and cancellation
- model policy
- future routing between providers

---

# 28. Why the gateway uses a semaphore

Your Mac has finite resources.

Suppose the gateway receives six requests while the model is configured for one active generation and a queue of two:

```text
Request 1 -> RUNNING
Request 2 -> QUEUED
Request 3 -> QUEUED
Request 4 -> REJECTED
Request 5 -> REJECTED
Request 6 -> REJECTED
```

This is admission control.

It prevents unlimited requests from reaching the LLM at once.

The implementation also releases the slot in a `finally` block so a failure or cancellation does not leak the slot.

---

# 29. Test backpressure

Run several requests at the same time:

```bash
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "req $i -> %{http_code} in %{time_total}s\n" \
    http://127.0.0.1:3000/v1/chat/completions \
    -H "authorization: Bearer $KEY" \
    -H 'content-type: application/json' \
    -d '{
      "model":"llama3.2:3b",
      "max_tokens":60,
      "messages":[{"role":"user","content":"Name five databases."}]
    }' &
done
wait
```

With the default settings, some requests should run, some should wait, and excess requests should receive `503` once the bounded queue is full.

Watch:

```text
http://127.0.0.1:3000/metrics
```

You should see queue depth and in-flight request counts change.

---

# 30. Test rate limiting

The default example configuration is:

```env
RATE_LIMIT_MAX=20
RATE_LIMIT_WINDOW=1 minute
```

Run:

```bash
for i in $(seq 1 25); do
  curl -s -o /dev/null -w "%{http_code} " \
    http://127.0.0.1:3000/v1/chat/completions \
    -H "authorization: Bearer $KEY" \
    -H 'content-type: application/json' \
    -d '{}'
done
echo
```

The expected pattern is that the first requests are processed and the later requests hit the `429` rate limit.

You can inspect Redis with:

```bash
docker compose exec redis redis-cli keys 'llmgw:*'
```

---

# 31. Cancellation

Start a streaming request:

```bash
curl -N http://127.0.0.1:3000/v1/chat/completions \
  -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d '{
    "model":"llama3.2:3b",
    "stream":true,
    "messages":[{"role":"user","content":"Explain distributed systems in detail."}]
  }'
```

Press `Ctrl-C` while it is generating.

The gateway propagates cancellation through an `AbortController` and releases the concurrency slot.

This is important because the server should stop doing expensive work when the client has already gone away.

---

# 32. Metrics

The gateway exposes:

```text
/metrics
```

Important metrics include:

```text
llm_ttft_seconds
llm_request_duration_seconds
llm_tokens_total
llm_rejected_total
llm_queue_depth
llm_in_flight
```

Prometheus scrapes the gateway.

Open:

```text
http://127.0.0.1:9090
```

Useful example queries:

```promql
histogram_quantile(0.95, sum(rate(llm_ttft_seconds_bucket[1m])) by (le))
```

```promql
llm_queue_depth
```

```promql
llm_in_flight
```

```promql
sum(rate(llm_tokens_total[1m])) by (kind)
```

---

# 33. Benchmarking

Run the benchmark script:

```bash
npm run bench -- 1 6
```

Then test higher client concurrency:

```bash
npm run bench -- 2 6
npm run bench -- 4 8
```

The benchmark reports:

```text
TTFT p50
TTFT p95
tok/s p50
total latency p95
successes
rejections
```

The point is not just to get one fast number.

The point is to understand what changes when you vary:

```text
model size
quantization
context length
OLLAMA_NUM_PARALLEL
MAX_CONCURRENCY
request concurrency
```

---

# 34. Tests and build

Unit tests (no database needed):

```bash
npm test
```

Integration tests run the real Fastify app against PostgreSQL with a scripted fake model. They need a throwaway database; CI uses `llmgw_test`:

```bash
createdb llmgw_test   # or use the postgres service from docker-compose.yml
TEST_DATABASE_URL=postgres://llmgw:llmgw@127.0.0.1:5432/llmgw_test npm run test:int
```

The integration suites cover conversations and streaming, forks, `/v1/me` and models, paged transcripts, `/v1/stats`, and the Ollama adapter against a fake upstream. The integration tests **truncate every table** in the database they point at, so never aim `TEST_DATABASE_URL` at data you want to keep.

The CLI has its own unit tests:

```bash
cd cli && npm test
```

Typecheck everything CI checks:

```bash
npm run typecheck && (cd cli && npm run typecheck)
```

Build TypeScript:

```bash
npm run build
```

Run the production build:

```bash
npm run start
```

---

# 35. Docker architecture on Apple Silicon

The current design deliberately keeps Ollama on the Mac host.

```text
Mac host
├── Ollama
│   └── Apple GPU
│
├── Fastify (development)
│
└── Docker Desktop
    ├── Redis
    └── Prometheus
```

The gateway can also be run in Docker for a more production-like setup:

```bash
docker compose --profile app up -d --build
```

In that configuration the container reaches host Ollama through:

```text
http://host.docker.internal:11434
```

The key idea is that the LLM workload stays on the host so it can use the Apple GPU/unified memory path.

---

# 36. Important 16 GB Mac recommendations

### Start small

Use:

```text
3B-4B Q4
```

for comfortable development.

A 7B-9B Q4 model can also be practical with a moderate context, but you need to watch memory pressure.

12B-14B models are much tighter on 16 GB.

### Keep the context controlled

Start with:

```text
4096
```

and increase only after measuring.

### Keep one model loaded

```env
OLLAMA_MAX_LOADED_MODELS=1
```

### Keep concurrency conservative

Start with:

```env
OLLAMA_NUM_PARALLEL=1
MAX_CONCURRENCY=1
```

### Watch memory pressure

Use macOS Activity Monitor.

Yellow or red memory pressure is a warning that you are pushing the machine too hard and may be swapping.

### Remember the MacBook Air has no fan

Long benchmarks can cause thermal throttling. A result from the first few seconds is not necessarily the same as a sustained result over a long run.

---

# 37. Environment variables

| Variable | Purpose |
|---|---|
| `HOST` | Gateway bind address |
| `PORT` | Gateway port |
| `OLLAMA_URL` | Ollama server address |
| `REDIS_URL` | Redis connection string |
| `API_KEYS` | Development API key list |
| `ALLOWED_MODELS` | Models permitted by the gateway |
| `MAX_CONCURRENCY` | Maximum simultaneous generations handled by the gateway |
| `MAX_QUEUE` | Maximum waiting requests |
| `RATE_LIMIT_MAX` | Requests allowed within the rate-limit window |
| `RATE_LIMIT_WINDOW` | Rate-limit window |
| `REQUEST_TIMEOUT_MS` | Request timeout |

Ollama-specific runtime settings used when starting the server include:

```text
OLLAMA_NUM_PARALLEL
OLLAMA_MAX_LOADED_MODELS
OLLAMA_KEEP_ALIVE
OLLAMA_FLASH_ATTENTION
```

These settings are important because they control how aggressively the local runtime uses limited memory and compute resources.

---

# 38. OpenAI-compatible API design

The gateway exposes:

```text
GET  /v1/model
GET  /v1/models
POST /v1/chat/completions
```

`GET /v1/model` requires a bearer API key and returns only the configured
`DEFAULT_MODEL`:

```json
{ "id": "llama3.2:3b", "default": true }
```

`GET /v1/models` requires a bearer API key and returns the models configured in
`ALLOWED_MODELS`, marking `DEFAULT_MODEL`:

```json
{
  "data": [
    { "id": "llama3.2:3b", "default": true },
    { "id": "backend-mentor", "default": false }
  ]
}
```

This means an OpenAI-shaped client can be pointed at your local gateway by changing the base URL.

Conceptually:

```text
OpenAI SDK
    |
    v
http://127.0.0.1:3000/v1
    |
    v
Your gateway
    |
    v
Ollama
```

The important architectural idea is that your application talks to **your contract**, not directly to a specific model runtime.

That makes the model a swappable dependency.

## Stateful conversation API

Authenticated conversations are stored in PostgreSQL:

```text
POST   /v1/conversations
GET    /v1/conversations
GET    /v1/conversations/:id
PATCH  /v1/conversations/:id
DELETE /v1/conversations/:id
POST   /v1/conversations/:id/messages
POST   /v1/conversations/:id/forks
GET    /v1/me
GET    /v1/models
GET    /v1/model
GET    /v1/stats
```

`GET /v1/conversations/:id` returns the transcript in pages so long conversations are never silently cut off. Query: `limit` (1 to 500, default 500) and `after` (a message `seq`, default 0). The response includes `messageCount` (the total) and `nextAfter`: the `seq` to pass as `after` for the next page, or `null` on the last page. Every message carries its `seq`.

`GET /v1/stats?hours=24&recent=5` summarizes the calling user's generations over the last `hours` (1 to 720): per model and provider it returns request counts (complete, partial, error), token totals, TTFT average, p50 and p95, average queue wait, and average tokens per second, plus the `recent` (0 to 50) latest generations. It never includes other users' data. `llm stats` prints it.

Fork at a message to create a new conversation with a snapshot of history through that message. The source is unchanged; the fork gets new message IDs and can use a different title or default model.

```http
POST /v1/conversations/{id}/forks
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "fromMessageId": "<message-id>",
  "title": "Try another approach",
  "defaultModel": "optional-allowed-model"
}
```

Only user and assistant messages in the source conversation can be fork points. Omit `title` and `defaultModel` to derive the title and inherit the source model. The response is `201 Created`; it includes the new conversation's `parentConversationId` and `forkedFromMessageId`.

---

# 39. Current limitations

The gateway, CLI, forks and tests are in place. Known gaps:

**Setup and distribution**

- Running it means starting PostgreSQL, Ollama and (optionally) Redis yourself and following a terminal procedure. There is no installer and no single-user mode without Postgres.
- Models are an allowlist in the environment (`ALLOWED_MODELS`), not a registry with context windows or capabilities.

**Security and keys**

- API keys are SHA-256 hashed on the server, but the CLI stores the raw key in a `0600` config file. An OS keychain option does not exist yet.
- Keys are created with `npm run key:create` only. There are no endpoints or commands to list, name, expire or revoke keys, and `api_keys` has no `last_used_at`.

**Product features not built yet**

- web UI
- conversation search, export and import
- recovery of an interrupted reply from the CLI
- multiple LLM providers and automatic model routing
- RAG / vector search
- MCP tools / agents
- Grafana dashboards
- response caching

These are future phases rather than missing pieces of the current core gateway.

---

# 40. Roadmap

The planned evolution is:

```text
Current
  |
  v
Gateway foundation
  |
  v
Postgres + users + conversations
  |
  v
Provider abstraction
  |
  v
CLI
  |
  v
Web UI + LLM telemetry
  |
  v
OpenAI / Anthropic providers
  |
  v
Model routing + token budgets
  |
  v
RAG + pgvector + citations
  |
  v
MCP + read-only agents
  |
  v
Grafana + caching + load shedding
```

The long-term architecture is:

```text
                         Clients
                 +----------+----------+
                 |          |          |
                Web        CLI     OpenAI SDK
                 |          |          |
                 +----------+----------+
                            |
                            v
                     Fastify Gateway
                            |
             +--------------+--------------+
             |              |              |
       Conversations     Provider       Observability
             |           abstraction          |
             |              |              Prometheus
             |        +-----+-----+
             |        |     |     |
             |      Ollama OpenAI Anthropic
             |        |
             |      Llama / Qwen
             |
          PostgreSQL
             |
           pgvector
             |
             v
             RAG
             |
             v
            MCP
             |
        +----+----+----+
        |         |    |
       Files     Git   DB/APIs
```

---

# 41. Why this is a useful backend project

This project is not only about running a local LLM.

It demonstrates backend concepts around an unusual workload:

```text
API design
authentication
rate limiting
bounded queues
concurrency control
backpressure
streaming
cancellation
timeouts
metrics
load testing
memory-aware configuration
model abstraction
```

The LLM is the workload. The engineering problem is how to safely expose and operate that workload.

---

# 42. A useful interview explanation

A simple explanation is:

> I built a local LLM gateway around Ollama and Llama 3.2 3B on an Apple Silicon Mac. The gateway exposes an OpenAI-compatible API and adds API-key authentication, rate limiting, bounded concurrency, queue backpressure, request cancellation, streaming, and Prometheus metrics. I benchmarked TTFT and token generation speed under different concurrency settings and tuned the system for the memory constraints of a 16 GB unified-memory machine.

The interesting engineering problem is not just generating text. It is controlling a memory- and bandwidth-heavy workload while still exposing it as a reliable backend service.

---

# 43. Useful commands cheat sheet

### Ollama

```bash
ollama list
ollama ps
ollama show llama3.2:3b
ollama run llama3.2:3b
ollama run llama3.2:3b --verbose
ollama stop llama3.2:3b
```

### Project

```bash
npm start                 # single-user mode unless .env sets DATABASE_URL
npm run dev               # watch mode, reads .env
npm run dev:single        # watch mode, forced single-user (no Docker)
npm run build
npm test                  # unit
npm run test:int          # integration on Postgres + Redis
npm run test:int:sqlite   # integration on SQLite
npm run openapi           # regenerate docs/openapi.json
npm run restore -- <file> # restore a single-user backup (assistant stopped)
npm run bench -- 1 6
llm doctor
```

### Docker

```bash
docker compose up -d

docker compose ps

docker compose logs -f

docker compose down
```

### Health / metrics

```bash
curl -s http://127.0.0.1:3000/healthz
curl -s http://127.0.0.1:3000/readyz
curl -s http://127.0.0.1:3000/metrics
```

---

# 44. Final mental model

If you remember only one diagram from this README, remember this:

```text
                MODEL WEIGHTS
              (parameters)
                    |
                    v
              loaded into RAM
                    |
                    +-------------------+
                    |                   |
                 Prefill              Decode
                    |                   |
                 TTFT                 tok/s
                    |                   |
                    +---------+---------+
                              |
                         KV cache
                              |
                     context length
                              |
                     memory pressure
                              |
                        concurrency
                              |
                              v
                       Gateway controls
                 auth / queue / limits / timeout
                              |
                              v
                           Ollama
                              |
                              v
                           Llama
                              |
                              v
                           M4 GPU
```

That is the foundation on which the rest of this project will be built.
