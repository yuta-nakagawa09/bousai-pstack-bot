# Health Check & Knowledge Base Explorer

## Sub-features
- `GET /api/health` returns active LLM mode (`gemini` / `groq` / `openrouter` / `local-rag`), model ID, KB count, and allowlisted domains.
- `GET /api/kb` supports `?category=` (validated by `KbCategorySchema`) and `?q=` filters.
- Web UI header displays live status pill and toggles the searchable/filterable Knowledge Base panel.

## How to get to it (user POV)
Check the top-right header status badge and click 「公開情報ナレッジ」 to browse entries by category and launch a question directly from any entry.

## Driving it with curl / browser
- `curl -sf http://127.0.0.1:3110/api/health`
- `curl -sf "http://127.0.0.1:3110/api/kb?category=tsunami"`
- `curl -i "http://127.0.0.1:3110/api/kb?category=invalid"` (expect HTTP `400`)
- Browser selectors: `[data-testid="provider-badge"]`, `[data-testid="kb-toggle"]`.

## Gotchas
- Both endpoints export `dynamic = "force-dynamic"` so Vercel env changes take effect immediately without stale static caching.
