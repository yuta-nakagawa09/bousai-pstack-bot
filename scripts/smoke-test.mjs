import { spawn } from "node:child_process";

const port = Number(process.env.SMOKE_PORT ?? "3107");
const baseUrl = `http://127.0.0.1:${port}`;

async function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        return res;
      }
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Smoke assertion failed: ${message}`);
  }
}

function assertSecurityHeaders(res, routeLabel) {
  assert(
    res.headers.get("x-frame-options") === "DENY",
    `${routeLabel} missing X-Frame-Options: DENY`,
  );
  assert(
    res.headers.get("x-content-type-options") === "nosniff",
    `${routeLabel} missing X-Content-Type-Options: nosniff`,
  );
  assert(
    Boolean(res.headers.get("referrer-policy")),
    `${routeLabel} missing Referrer-Policy`,
  );
  assert(
    Boolean(res.headers.get("permissions-policy")),
    `${routeLabel} missing Permissions-Policy`,
  );
  assert(
    Boolean(res.headers.get("content-security-policy")),
    `${routeLabel} missing Content-Security-Policy`,
  );
}

async function main() {
  const child = spawn(
    process.execPath,
    ["./node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    },
  );

  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    const healthRes = await waitForHealth();
    assertSecurityHeaders(healthRes, "GET /api/health");
    const health = await healthRes.json();
    assert(health.status === "ok", "health.status should be ok");
    assert(health.kbCount >= 10, `expected kbCount >= 10, got ${health.kbCount}`);

    const homeRes = await fetch(`${baseUrl}/`);
    assert(homeRes.status === 200, `GET / returned ${homeRes.status}`);
    assertSecurityHeaders(homeRes, "GET /");
    const homeHtml = await homeRes.text();
    assert(homeHtml.includes("防災ナビ Bot"), "GET / missing app title");

    const kbRes = await fetch(`${baseUrl}/api/kb?category=tsunami`);
    assert(kbRes.status === 200, `GET /api/kb returned ${kbRes.status}`);
    const kbBody = await kbRes.json();
    assert(kbBody.count >= 1, "GET /api/kb?category=tsunami returned 0 entries");

    const longKbRes = await fetch(`${baseUrl}/api/kb?q=${"a".repeat(201)}`);
    assert(
      longKbRes.status === 400,
      `GET /api/kb with 201-char q expected 400, got ${longKbRes.status}`,
    );

    const evilOriginRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: "備蓄" }],
      }),
    });
    assert(
      evilOriginRes.status === 403,
      `POST /api/chat with cross-origin expected 403, got ${evilOriginRes.status}`,
    );

    const oversizedRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "あ".repeat(6000) }],
      }),
    });
    assert(
      oversizedRes.status === 413,
      `POST /api/chat with >16KB body expected 413, got ${oversizedRes.status}`,
    );

    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "警戒レベル4と5の違いを教えて" }],
      }),
    });
    assert(chatRes.status === 200, `POST /api/chat returned ${chatRes.status}`);
    const ndjson = await chatRes.text();
    const events = ndjson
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

    assert(meta && meta.citations.length > 0, "POST /api/chat returned no citations");
    assert(text.includes("避難指示") && text.includes("緊急安全確保"), "chat text missing expected facts");
    assert(done?.type === "done", "stream missing done event");

    console.log(
      JSON.stringify(
        {
          status: "ok",
          port,
          health,
          securityChecks: {
            headers: "ok",
            kbQueryLength400: longKbRes.status,
            crossOrigin403: evilOriginRes.status,
            oversizedBody413: oversizedRes.status,
          },
          tsunamiKbCount: kbBody.count,
          chatMode: meta.mode,
          citationsCount: meta.citations.length,
          answerLength: text.length,
        },
        null,
        2,
      ),
    );
  } finally {
    if (!child.killed && child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill("SIGKILL");
          resolve();
        }, 3000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (stderr.trim().length > 0 && process.exitCode) {
      console.error(stderr);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
