---
name: verify-bousai-bot
description: "Verification skill for 防災ナビ Bot (bousai-pstack-bot) — drives the Next.js web UI and HTTP API endpoints (/api/health, /api/kb, /api/chat) to prove grounded disaster-prevention answers, official .go.jp citations, and clean teardown."
---

# verify-bousai-bot

Project-local verification skill generated according to pstack's `create-verification-skill` standard.
Read this before claiming any change to `bousai-pstack-bot` works.

## Launch

Ensure production build exists (`.next/`), then start an isolated `next start` server on a dedicated port (default `3110`):

```bash
npm run build
PORT=3110 npx next start -H 127.0.0.1 -p 3110
```

Ready means `GET http://127.0.0.1:3110/api/health` returns HTTP `200` with JSON `{"status":"ok",...}` and `kbCount >= 10`.
Two instances can run side by side as long as each uses a distinct `VERIFY_PORT` / `PORT` (the app is stateless with no local database).

## Doctor

Read-only check confirming the running instance is worth driving:

```bash
curl -sf http://127.0.0.1:3110/api/health | jq '{status, mode, model, kbCount, verifiedDomains}'
```

Expected: `status: "ok"`, `kbCount: 13` (or current KB count `>= 10`), and `verifiedDomains` containing only `www.kantei.go.jp`, `www.jma.go.jp`, `www.bousai.go.jp`.

## Drive

Run the automated end-to-end verification helper:

```bash
.agents/skills/verify-bousai-bot/scripts/verify.sh
```

Override the isolated port if needed:

```bash
VERIFY_PORT=3115 .agents/skills/verify-bousai-bot/scripts/verify.sh
```

For browser verification (via Antigravity `/browser` or Playwright), use these stable handles:
- Provider status pill: `[data-testid="provider-badge"]`
- Public knowledge panel toggle: `[data-testid="kb-toggle"]`
- Starter question chips: `[data-testid="starter-prompt"]`
- Streaming assistant response bubble: `[data-testid="assistant-message"]`
- Official `.go.jp` citation links: `[data-testid="citation-link"]`
- Question input: `input[aria-label="防災に関する質問"]`

Feature map index: [`features/README.md`](./features/README.md).

## Evidence

- `scripts/verify.sh` writes structured proof JSON to `.verify-evidence/latest.json` (gitignored, preserved after server teardown).
- Proof standards:
  1. Exercise the real built HTTP server (`next start`), not unit-test mocks alone.
  2. Assert HTTP status codes, NDJSON event sequence (`meta` -> `delta` -> `done`), official `.go.jp` citations, and grounded Japanese answer facts for multiple real user queries.
  3. Also confirm invalid requests (`POST /api/chat` with empty messages) return HTTP `400`.
  4. Verify `.verify-evidence/latest.json` still exists after cleanup finishes.

## Cleanup

`scripts/verify.sh` records the exact PID of the `next start` process it launched and kills only that PID in a `trap EXIT` handler (never `pkill` by process name). Proof artifacts in `.verify-evidence/` are never deleted by cleanup.

## Helpers

- `.agents/skills/verify-bousai-bot/scripts/verify.sh` (executable): builds if `.next/BUILD_ID` is absent, boots `next start`, runs Doctor, drives `/`, `/api/health`, `/api/kb`, invalid `POST /api/chat`, and 3 real Japanese disaster-prevention queries, saves `.verify-evidence/latest.json`, tears down its own PID, and confirms the proof artifact survived cleanup.
