# Security policy

This project holds people's private conversations, so security reports are taken seriously.

## Reporting a vulnerability

**Please don't open a public issue.** Report it privately through GitHub:
[Report a vulnerability](https://github.com/japp47/local-llm-gateway/security/advisories/new)
(the **Security** tab of the repository → **Report a vulnerability**).

Include what you found, how to reproduce it, the version (`npm ls -g local-llm-gateway`,
or `package.json` in a clone), the run mode (single-user or server) and your OS. Remove any real API keys
or conversation content.

This is a one-person project. You can expect an acknowledgement within a week, and a fix or
a plan as soon as practical. Once it's fixed you'll be credited in the changelog, unless you
prefer not to be.

## Supported versions

Only the latest published version on npm gets security fixes.

## What counts

Especially welcome:

- A way to use the assistant without a valid key or session, or to reach another user's
  conversations (server mode).
- A way for another website, or a device on the network, to act with a browser's signed-in
  session (cookie, Host or Origin checks), or to pair or remove devices from a phone.
- An API key or session token written to a log, a response, or a file readable by others.
- A privacy receipt that says an answer was made on this computer when it wasn't, or a
  cloud model used while `CLOUD_MODELS` is not `allow`.
- A backup or restore that loses or exposes data.

Not in scope: problems that need someone already in control of your computer or your user
account; Ollama itself (report those to [Ollama](https://github.com/ollama/ollama)); and
"same Wi-Fi" phone access being unencrypted, which is documented. Use Tailscale for
encryption.
