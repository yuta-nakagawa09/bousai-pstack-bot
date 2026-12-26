import { spawn } from "node:child_process";

const port = Number(process.env.SMOKE_PORT ?? "3107");
const baseUrl = `http://127.0.0.1:${port}`;

async function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        return await res.json();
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
    const health = await waitForHealth();
    assert(health.status === "ok", "health.status should be ok");
    assert(health.kbCount >= 10, `expected kbCount >= 10, got ${health.kbCount}`);

    const homeRes = await fetch(`${baseUrl}/`);
    assert(homeRes.status === 200, `GET / returned ${homeRes.status}`);
    const homeHtml = await homeRes.text();
    assert(homeHtml.includes("防災ナビ Bot"), "GET / missing app title");

    const kbRes = await fetch(`${baseUrl}/api/kb?category=tsunami`);
    assert(kbRes.status === 200, `GET /api/kb returned ${kbRes.status}`);
    const kbBody = await kbRes.json();
    assert(kbBody.count >= 1, "GET /api/kb?category=tsunami returned 0 entries");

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
