# Health Check & Knowledge Base Explorer

## Sub-features
- `GET /api/health` returns active LLM mode (`gemini` / `groq` / `openrouter` / `local-rag`), model ID, KB count, and allowlisted domains.
- `GET /api/kb` supports `?category=` (validated by `KbCategorySchema`) and `?q=` filters via shared `filterKbEntries`.
- `GET /icon.svg` serves the SVG app icon (`image/svg+xml`).
- Web UI header displays live status pill and toggles the searchable/filterable Knowledge Base panel (sticky below the header on desktop).

## How to get to it (user POV)
Check the top-right header status badge and click 「公開情報ナレッジ」 to search by keyword or filter by category and launch a question directly from any entry.

## Driving it with curl / browser
- `curl -sf http://127.0.0.1:3110/api/health`
- `curl -sf "http://127.0.0.1:3110/api/kb?category=tsunami"`
- `curl -sf "http://127.0.0.1:3110/api/kb?q=171"`
- `curl -i http://127.0.0.1:3110/icon.svg` (expect HTTP `200` and `image/svg+xml`)
- `curl -i "http://127.0.0.1:3110/api/kb?category=invalid"` (expect HTTP `400`)
- Browser selectors: `[data-testid="provider-badge"]`, `[data-testid="kb-toggle"]`, `[data-testid="kb-search"]`.

## Gotchas
- Both API endpoints export `dynamic = "force-dynamic"` so Vercel env changes take effect immediately without stale static caching.
