import { describe, expect, it } from "vitest";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";
import { createChatStreamResponse } from "@/lib/chat-service";
import type { Citation } from "@/lib/kb-schema";

type ParsedEvent =
  | {
      type: "meta";
      mode: string;
      model: string;
      providerLabel: string;
      citations: Citation[];
      fallbackNotice?: string;
    }
  | { type: "delta"; text: string }
  | { type: "done" };

async function readNdjsonEvents(response: Response): Promise<ParsedEvent[]> {
  const raw = await response.text();
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as ParsedEvent);
}

const ZERO_USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 12, text: 12, reasoning: 0 },
};

describe("createChatStreamResponse", () => {
  it("returns HTTP 400 without exposing schema issues for invalid or oversized payloads", async () => {
    const res1 = await createChatStreamResponse({ messages: [] });
    expect(res1.status).toBe(400);
    const body1 = (await res1.json()) as Record<string, unknown>;
    expect(body1.issues).toBeUndefined();

    const res2 = await createChatStreamResponse({
      messages: [{ role: "assistant", content: "hi" }],
    });
    expect(res2.status).toBe(400);

    const res3 = await createChatStreamResponse({
      messages: [
        { role: "user", content: "あ".repeat(900) },
        { role: "assistant", content: "い".repeat(900) },
        { role: "user", content: "う".repeat(900) },
        { role: "assistant", content: "え".repeat(900) },
        { role: "user", content: "お".repeat(900) },
      ],
    });
    expect(res3.status).toBe(400);
  });

  it("bypasses external LLM when no KB entry matches the query", async () => {
    const mockModel = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("LLM must not be called for out-of-domain queries");
      },
    });

    const response = await createChatStreamResponse(
      {
        messages: [{ role: "user", content: "今日のランチのおすすめパスタは？" }],
      },
      {
        provider: {
          mode: "openrouter",
          modelId: "openrouter/free",
          label: "OpenRouter 無料モデル",
          createModel: () => mockModel,
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    expect(mockModel.doStreamCalls).toHaveLength(0);
    expect(meta?.mode).toBe("local-rag");
    expect(meta?.citations).toEqual([]);
  });

  it("streams grounded facts and official citations in local-rag mode", async () => {
    const response = await createChatStreamResponse(
      {
        messages: [
          { role: "user", content: "飲料水は1人1日何リットル備蓄すればいい？" },
        ],
      },
      {
        provider: {
          mode: "local-rag",
          modelId: "deterministic-rag-v1",
          label: "公開ナレッジ直接検索モード (APIキー不要)",
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    const fullText = events
      .filter((e): e is Extract<ParsedEvent, { type: "delta" }> => e.type === "delta")
      .map((e) => e.text)
      .join("");

    expect(meta?.mode).toBe("local-rag");
    expect(meta?.citations.some((c) => c.sourceUrl.includes("kantei.go.jp"))).toBe(true);
    expect(fullText).toContain("3リットル");
    expect(events[events.length - 1]?.type).toBe("done");
  });

  it("streams Free LLM responses via Vercel AI SDK streamText", async () => {
    const mockParts: LanguageModelV4StreamPart[] = [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "首相官邸の防災の手引きによると、" },
      { type: "text-delta", id: "t1", delta: "飲料水は1人1日3リットルが目安です。" },
      { type: "text-end", id: "t1" },
      {
        type: "finish",
        usage: ZERO_USAGE,
        finishReason: { unified: "stop", raw: "stop" },
      },
    ];

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: mockParts,
        }),
      }),
    });

    const response = await createChatStreamResponse(
      {
        messages: [{ role: "user", content: "飲料水の備蓄目安は？" }],
      },
      {
        provider: {
          mode: "gemini",
          modelId: "gemini-3.8-flash",
          label: "Google Gemini 無料枠",
          createModel: () => mockModel,
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    const fullText = events
      .filter((e): e is Extract<ParsedEvent, { type: "delta" }> => e.type === "delta")
      .map((e) => e.text)
      .join("");

    expect(meta?.mode).toBe("gemini");
    expect(meta?.fallbackNotice).toBeUndefined();
    expect(meta?.citations.length).toBeGreaterThan(0);
    expect(fullText).toBe(
      "首相官邸の防災の手引きによると、飲料水は1人1日3リットルが目安です。",
    );
    expect(events[events.length - 1]?.type).toBe("done");
  });

  it("falls back to local-rag with notice when upstream Free LLM errors before output", async () => {
    const errorParts: LanguageModelV4StreamPart[] = [
      { type: "error", error: new Error("429 Too Many Requests") },
    ];

    const failingModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: errorParts,
        }),
      }),
    });

    const response = await createChatStreamResponse(
      {
        messages: [{ role: "user", content: "災害用伝言ダイヤル171とは？" }],
      },
      {
        provider: {
          mode: "gemini",
          modelId: "gemini-3.8-flash",
          label: "Google Gemini 無料枠",
          createModel: () => failingModel,
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    const fullText = events
      .filter((e): e is Extract<ParsedEvent, { type: "delta" }> => e.type === "delta")
      .map((e) => e.text)
      .join("");

    expect(meta?.mode).toBe("local-rag");
    expect(meta?.fallbackNotice).toBeTruthy();
    expect(fullText).toContain("171");
    expect(events[events.length - 1]?.type).toBe("done");
  });

  it("retries once when the first stream finishes empty (e.g. reasoning exhaustion) and succeeds on the second attempt", async () => {
    const emptyLengthStream: LanguageModelV4StreamPart[] = [
      {
        type: "finish",
        usage: ZERO_USAGE,
        finishReason: { unified: "length", raw: "length" },
      },
    ];
    const okStream: LanguageModelV4StreamPart[] = [
      { type: "text-start", id: "t2" },
      { type: "text-delta", id: "t2", delta: "災害用伝言ダイヤルは「171」に電話します。" },
      { type: "text-end", id: "t2" },
      {
        type: "finish",
        usage: ZERO_USAGE,
        finishReason: { unified: "stop", raw: "stop" },
      },
    ];

    let callIndex = 0;
    const mockModel = new MockLanguageModelV4({
      doStream: async () => {
        callIndex += 1;
        return {
          stream: simulateReadableStream({
            chunks: callIndex === 1 ? emptyLengthStream : okStream,
          }),
        };
      },
    });

    const response = await createChatStreamResponse(
      {
        messages: [{ role: "user", content: "災害用伝言ダイヤル171の使い方は？" }],
      },
      {
        provider: {
          mode: "openrouter",
          modelId: "openrouter/free",
          label: "OpenRouter 無料モデル",
          createModel: () => mockModel,
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    const fullText = events
      .filter((e): e is Extract<ParsedEvent, { type: "delta" }> => e.type === "delta")
      .map((e) => e.text)
      .join("");

    expect(mockModel.doStreamCalls).toHaveLength(2);
    expect(meta?.mode).toBe("openrouter");
    expect(meta?.fallbackNotice).toBeUndefined();
    expect(fullText).toBe("災害用伝言ダイヤルは「171」に電話します。");
  });

  it("falls back to local-rag after two consecutive empty streams", async () => {
    const emptyStream: LanguageModelV4StreamPart[] = [
      {
        type: "finish",
        usage: ZERO_USAGE,
        finishReason: { unified: "length", raw: "length" },
      },
    ];

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({ chunks: emptyStream }),
      }),
    });

    const response = await createChatStreamResponse(
      {
        messages: [{ role: "user", content: "災害用伝言ダイヤル171の使い方は？" }],
      },
      {
        provider: {
          mode: "openrouter",
          modelId: "openrouter/free",
          label: "OpenRouter 無料モデル",
          createModel: () => mockModel,
        },
      },
    );

    expect(response.status).toBe(200);
    const events = await readNdjsonEvents(response);
    const meta = events.find((e) => e.type === "meta");
    const fullText = events
      .filter((e): e is Extract<ParsedEvent, { type: "delta" }> => e.type === "delta")
      .map((e) => e.text)
      .join("");

    expect(mockModel.doStreamCalls).toHaveLength(2);
    expect(meta?.mode).toBe("local-rag");
    expect(meta?.fallbackNotice).toBeTruthy();
    expect(fullText).toContain("171");
  });
});
