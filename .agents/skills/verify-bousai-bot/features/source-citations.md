# Official Source Citations

## Sub-features
- Every matched answer returns `Citation[]` in the NDJSON `meta` event.
- Every citation URL uses `https:` and belongs to the allowlisted official domains (`www.kantei.go.jp`, `www.jma.go.jp`, `www.bousai.go.jp`).
- Each citation renders source organization badge, title, `verifiedDate`, and an external link (`target="_blank" rel="noopener noreferrer"`).

## How to get to it (user POV)
Submit any disaster-prevention question on `/` and inspect the 「参照した公的オープン情報」 section below the assistant's response.

## Driving it with curl / browser
- Scripted: `.agents/skills/verify-bousai-bot/scripts/verify.sh` validates `sourceUrl` hostname and `https:` protocol for every citation returned.
- Browser selector: `[data-testid="citation-link"]`.

## Gotchas
- Never bypass `scripts/validate-kb.ts` when adding new entries; non-allowlisted domains fail CI (`npm run validate:kb`).
- `verifiedDate` reflects the date the primary `.go.jp` page was inspected, not necessarily the live page's last-modified timestamp.
