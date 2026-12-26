# Chat Q&A Streaming

## Sub-features
- Starter prompt chips submit Japanese disaster-prevention questions immediately.
- Free-text question input submits via Enter or send button.
- Streaming NDJSON response (`meta` -> `delta` -> `done`) renders incrementally without blank bubbles.
- Automatic fallback to `local-rag` when no API key is configured or an upstream free LLM returns an error.
- Invalid empty payloads return HTTP `400`.

## How to get to it (user POV)
Open `/` in a browser. Click any starter prompt chip or type a question in the input labeled 「防災に関する質問」 and press Send.

## Driving it with curl / browser
- Scripted: `.agents/skills/verify-bousai-bot/scripts/verify.sh`
- Direct HTTP:
  ```bash
  curl -sS -X POST http://127.0.0.1:3110/api/chat \
    -H "Content-Type: application/json" \
    -d '{"messages":[{"role":"user","content":"水や食料は何日分備蓄すればいい？"}]}'
  ```
- Browser selectors: `[data-testid="starter-prompt"]`, `input[aria-label="防災に関する質問"]`, `[data-testid="assistant-message"]`.

## Gotchas
- When running without `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`, `meta.mode` is `"local-rag"` — this is expected and healthy.
- Unrelated chitchat queries return HTTP `200` with `citations: []` and a polite list of supported disaster topics.
