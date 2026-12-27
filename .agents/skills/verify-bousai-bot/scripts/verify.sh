#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
PORT="${VERIFY_PORT:-3110}"
BASE_URL="http://127.0.0.1:${PORT}"
EVIDENCE_DIR="${ROOT_DIR}/.verify-evidence"
EVIDENCE_FILE="${EVIDENCE_DIR}/latest.json"
SERVER_LOG="${EVIDENCE_DIR}/server.log"

mkdir -p "${EVIDENCE_DIR}"
cd "${ROOT_DIR}"

if [[ ! -f ".next/BUILD_ID" ]]; then
  echo "[verify] .next/BUILD_ID missing; running npm run build..."
  npm run build
fi

node "./node_modules/next/dist/bin/next" start -H 127.0.0.1 -p "${PORT}" >"${SERVER_LOG}" 2>&1 &
SERVER_PID=$!

cleanup() {
  if kill -0 "${SERVER_PID}" 2>/dev/null; then
    kill "${SERVER_PID}" 2>/dev/null || true
    for _ in $(seq 1 15); do
      if ! kill -0 "${SERVER_PID}" 2>/dev/null; then
        break
      fi
      sleep 0.2
    done
    if kill -0 "${SERVER_PID}" 2>/dev/null; then
      kill -9 "${SERVER_PID}" 2>/dev/null || true
    fi
  fi
}
trap cleanup EXIT

READY=0
for _ in $(seq 1 60); do
  if curl -sf "${BASE_URL}/api/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.5
done

if [[ "${READY}" -ne 1 ]]; then
  echo "[verify] ERROR: server did not become ready at ${BASE_URL}/api/health" >&2
  cat "${SERVER_LOG}" >&2 || true
  exit 1
fi

export BASE_URL EVIDENCE_FILE PORT
node - <<'NODE'
const fs = require("node:fs");

const baseUrl = process.env.BASE_URL;
const evidenceFile = process.env.EVIDENCE_FILE;
const port = Number(process.env.PORT);

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function ask(question) {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: question }] }),
  });
  assert(res.status === 200, `POST /api/chat failed with ${res.status} for: ${question}`);
  const raw = await res.text();
  const events = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const meta = events.find((e) => e.type === "meta");
  const text = events
    .filter((e) => e.type === "delta")
    .map((e) => e.text)
    .join("");
  const done = events[events.length - 1];
  assert(meta && meta.citations.length > 0, `No citations returned for: ${question}`);
  assert(done?.type === "done", `Missing done event for: ${question}`);
  for (const c of meta.citations) {
    assert(c.sourceUrl.startsWith("https://"), `Non-https citation: ${c.sourceUrl}`);
    assert(
      ["www.kantei.go.jp", "www.jma.go.jp", "www.bousai.go.jp"].includes(new URL(c.sourceUrl).hostname),
      `Unapproved domain in citation: ${c.sourceUrl}`,
    );
  }
  return {
    question,
    mode: meta.mode,
    model: meta.model,
    fallbackNotice: meta.fallbackNotice ?? null,
    citationCount: meta.citations.length,
    citationUrls: meta.citations.map((c) => c.sourceUrl),
    answerPreview: text.slice(0, 120),
    answerLength: text.length,
  };
}

(async () => {
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert(healthRes.status === 200, "Doctor failed: /api/health");
  assert(healthRes.headers.get("x-frame-options") === "DENY", "/api/health missing X-Frame-Options: DENY");
  assert(healthRes.headers.get("x-content-type-options") === "nosniff", "/api/health missing nosniff");
  const health = await healthRes.json();
  assert(health.status === "ok", "health.status !== ok");
  assert(health.kbCount >= 10, `kbCount < 10 (${health.kbCount})`);

  const homeRes = await fetch(`${baseUrl}/`);
  assert(homeRes.status === 200, "GET / failed");
  assert(homeRes.headers.get("x-frame-options") === "DENY", "GET / missing X-Frame-Options: DENY");
  assert(homeRes.headers.get("x-content-type-options") === "nosniff", "GET / missing nosniff");
  assert(Boolean(homeRes.headers.get("referrer-policy")), "GET / missing Referrer-Policy");
  assert(Boolean(homeRes.headers.get("permissions-policy")), "GET / missing Permissions-Policy");
  assert(Boolean(homeRes.headers.get("content-security-policy")), "GET / missing Content-Security-Policy");
  const homeHtml = await homeRes.text();
  assert(homeHtml.includes("防災ナビ Bot"), "GET / missing title");

  const kbRes = await fetch(`${baseUrl}/api/kb`);
  assert(kbRes.status === 200, "GET /api/kb failed");
  const kbData = await kbRes.json();
  assert(kbData.count === health.kbCount, "kb count mismatch between /api/kb and /api/health");

  const kbSearchRes = await fetch(`${baseUrl}/api/kb?q=171`);
  assert(kbSearchRes.status === 200, "GET /api/kb?q=171 failed");
  const kbSearchData = await kbSearchRes.json();
  const kbSearchMatch = kbSearchData.entries.some((e) => e.id === "kantei-safety-171");
  assert(kbSearchMatch, "GET /api/kb?q=171 did not return kantei-safety-171");

  const longKbRes = await fetch(`${baseUrl}/api/kb?q=${"a".repeat(201)}`);
  assert(longKbRes.status === 400, `Expected 400 for 201-char q, got ${longKbRes.status}`);

  const iconRes = await fetch(`${baseUrl}/icon.svg`);
  assert(iconRes.status === 200, `GET /icon.svg returned ${iconRes.status}`);
  const iconContentType = iconRes.headers.get("content-type") ?? "";
  assert(
    iconContentType.includes("image/svg+xml"),
    `GET /icon.svg returned unexpected content-type: ${iconContentType}`,
  );

  const evilOriginRes = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ messages: [{ role: "user", content: "備蓄" }] }),
  });
  assert(evilOriginRes.status === 403, `Expected 403 for cross-origin, got ${evilOriginRes.status}`);

  const oversizedRes = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "あ".repeat(6000) }] }),
  });
  assert(oversizedRes.status === 413, `Expected 413 for oversized body, got ${oversizedRes.status}`);

  const badRes = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [] }),
  });
  assert(badRes.status === 400, `Expected 400 for empty messages, got ${badRes.status}`);

  const q1 = await ask("水や食料は何日分備蓄すればいい？");
  assert(q1.answerPreview.includes("備蓄") || q1.answerLength > 40, "Unexpected q1 answer");

  const q2 = await ask("警戒レベル4と5の違いを教えて");
  assert(q2.citationUrls.some((u) => u.includes("www.jma.go.jp")), "q2 missing jma.go.jp citation");

  const q3 = await ask("災害用伝言ダイヤル171の使い方と体験利用日は？");
  assert(q3.citationUrls.some((u) => u.includes("www.kantei.go.jp")), "q3 missing kantei.go.jp citation");

  const evidence = {
    verifiedAt: new Date().toISOString(),
    status: "passed",
    port,
    health,
    homeStatus: homeRes.status,
    iconStatus: iconRes.status,
    kbSearchMatch,
    securityChecks: {
      headersVerified: true,
      kbQueryLengthStatus: longKbRes.status,
      crossOriginStatus: evilOriginRes.status,
      oversizedBodyStatus: oversizedRes.status,
    },
    invalidPayloadStatus: badRes.status,
    queries: [q1, q2, q3],
  };

  fs.writeFileSync(evidenceFile, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
})().catch((err) => {
  console.error("[verify] FAILED:", err);
  process.exit(1);
});
NODE

echo "[verify] Evidence saved to ${EVIDENCE_FILE}"
