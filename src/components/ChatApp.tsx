"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  Info,
  Loader2,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { filterKbEntries } from "@/lib/kb-filter";
import type { Citation, KbCategory, KbEntry } from "@/lib/kb-schema";

interface HealthInfo {
  status: string;
  mode: string;
  model: string;
  providerLabel: string;
  kbCount: number;
  verifiedDomains: string[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  mode?: string;
  model?: string;
  providerLabel?: string;
  fallbackNotice?: string;
  error?: string;
}

type StreamChunk =
  | {
      type: "meta";
      mode: string;
      model: string;
      providerLabel: string;
      citations: Citation[];
      fallbackNotice?: string;
    }
  | { type: "delta"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

const STARTER_PROMPTS = [
  "水や食料は何日分備蓄すればいい？",
  "警戒レベル4と5の違いを教えて",
  "災害用伝言ダイヤル171の使い方と体験利用日は？",
  "南海トラフ地震臨時情報の4種類とは？",
  "津波警報が出たらどう行動すべき？",
] as const;

const CATEGORY_OPTIONS: readonly { value: KbCategory | "all"; label: string }[] = [
  { value: "all", label: "すべて" },
  { value: "stockpile", label: "備蓄・事前準備" },
  { value: "earthquake", label: "地震・巨大地震" },
  { value: "tsunami", label: "津波" },
  { value: "alert-level", label: "警戒レベル" },
  { value: "evacuation", label: "避難行動" },
  { value: "communication", label: "安否確認" },
  { value: "policy", label: "防災白書・DX" },
];

export function ChatApp() {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [kbEntries, setKbEntries] = useState<KbEntry[]>([]);
  const [kbOpen, setKbOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [kbCategory, setKbCategory] = useState<KbCategory | "all">("all");
  const [kbQuery, setKbQuery] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messageSeqRef = useRef(0);

  useEffect(() => {
    void (async () => {
      try {
        const [healthRes, kbRes] = await Promise.all([
          fetch("/api/health"),
          fetch("/api/kb"),
        ]);
        if (healthRes.ok) {
          setHealth((await healthRes.json()) as HealthInfo);
        }
        if (kbRes.ok) {
          const data = (await kbRes.json()) as { entries: KbEntry[] };
          setKbEntries(data.entries);
        }
      } catch {
        // Keep initial UI usable if metadata fetch temporarily fails
      }
    })();

    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const filteredKb = filterKbEntries(kbEntries, {
    category: kbCategory,
    query: kbQuery,
  });

  async function submitQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (!question || isStreaming) return;

    messageSeqRef.current += 1;
    const seq = messageSeqRef.current;

    const userMsg: ChatMessage = {
      id: `user-${seq}`,
      role: "user",
      content: question,
    };
    const assistantId = `assistant-${seq}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
    };

    const nextHistory = [...messages, userMsg].map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setInput("");
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextHistory }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let errorMessage = `サーバーエラーが発生しました (${response.status})`;
        try {
          const body = (await response.json()) as { error?: string };
          if (body.error) errorMessage = body.error;
        } catch {
          // Use generic HTTP status error
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, error: errorMessage } : m,
          ),
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const chunk = JSON.parse(trimmed) as StreamChunk;
          if (chunk.type === "meta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      mode: chunk.mode,
                      model: chunk.model,
                      providerLabel: chunk.providerLabel,
                      citations: chunk.citations,
                      fallbackNotice: chunk.fallbackNotice,
                    }
                  : m,
              ),
            );
          } else if (chunk.type === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: `${m.content}${chunk.text}` }
                  : m,
              ),
            );
          } else if (chunk.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, error: chunk.message } : m,
              ),
            );
          }
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                error:
                  "通信エラーが発生しました。時間をおいて再度お試しください。",
              }
            : m,
        ),
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight sm:text-lg">
                防災ナビ Bot
              </h1>
              <p className="text-xs text-slate-300">
                公的オープン情報（首相官邸・気象庁・防災庁）出典付きガイド
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="provider-badge"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-slate-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {health ? health.providerLabel : "ステータス確認中..."}
            </span>

            <button
              type="button"
              data-testid="kb-toggle"
              onClick={() => setKbOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 ring-1 ring-slate-700 transition hover:bg-slate-700"
            >
              <BookOpen className="h-3.5 w-3.5" />
              公開情報ナレッジ ({health?.kbCount ?? kbEntries.length}件)
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 py-5">
        <main className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              本ボットは平時の学習・確認用の公開情報ガイドです。実際の災害発生時は、お住まいの自治体の避難情報や気象庁の最新発表（テレビ・ラジオ・防災アプリ等）を最優先に行動してください。無料LLM利用時は入力内容がサービス改善等に使われる場合があるため、個人情報・機密情報は送信しないでください。
            </p>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setSetupOpen((open) => !open)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              <span className="inline-flex items-center gap-2">
                <Info className="h-4 w-4 text-teal-600" />
                無料LLM（Gemini / Groq / OpenRouter）の設定方法
              </span>
              <span className="text-xs text-slate-500">
                {setupOpen ? "閉じる" : "開く"}
              </span>
            </button>
            {setupOpen && (
              <div className="space-y-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-700">
                <p>
                  Vercel の Environment Variables に以下のいずれか1つを設定すると、無料枠LLMによる自然な会話回答が有効になります。未設定でも「公開ナレッジ直接検索モード」で出典付き回答がそのまま動作します。
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <strong>推奨: Google Gemini API 無料枠</strong> —{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      GOOGLE_GENERATIVE_AI_API_KEY
                    </code>{" "}
                    （Google AI Studio で無料発行・クレジットカード不要、既定モデル:{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      gemini-3.8-flash
                    </code>
                    ）
                  </li>
                  <li>
                    <strong>Groq 無料枠</strong> —{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      GROQ_API_KEY
                    </code>{" "}
                    （既定モデル:{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      llama-3.3-70b-versatile
                    </code>
                    ）
                  </li>
                  <li>
                    <strong>OpenRouter 無料モデル</strong> —{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      OPENROUTER_API_KEY
                    </code>{" "}
                    （既定モデル:{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5">
                      openrouter/free
                    </code>
                    ）
                  </li>
                </ul>
              </div>
            )}
          </section>

          <section className="flex min-h-[420px] flex-1 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-5 py-8 text-center">
                  <div className="space-y-2">
                    <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">
                      防災の備え・避難・警報について質問できます
                    </h2>
                    <p className="mx-auto max-w-xl text-sm text-slate-600">
                      登録された公的オープン情報（首相官邸・気象庁・防災庁）のみを根拠に、出典リンク付きで回答します。
                    </p>
                  </div>
                  <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        data-testid="starter-prompt"
                        onClick={() => void submitQuestion(prompt)}
                        className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-900 sm:text-sm"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-slate-900 px-4 py-2.5 text-sm text-white">
                        {msg.content}
                      </div>
                    ) : (
                      <article
                        data-testid="assistant-message"
                        className="max-w-[92%] space-y-3 rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900"
                      >
                        {msg.fallbackNotice && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                            {msg.fallbackNotice}
                          </div>
                        )}

                        {msg.error ? (
                          <p className="text-red-700">{msg.error}</p>
                        ) : msg.content ? (
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>公開情報を検索して回答を作成しています...</span>
                          </div>
                        )}

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="space-y-1.5 border-t border-slate-200 pt-2.5">
                            <p className="text-[11px] font-semibold text-slate-500">
                              参照した公的オープン情報
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {msg.citations.map((citation) => (
                                <a
                                  key={citation.id}
                                  data-testid="citation-link"
                                  href={citation.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-900 transition hover:bg-emerald-100"
                                >
                                  <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    {citation.sourceOrg}
                                  </span>
                                  <span className="max-w-[260px] truncate">
                                    {citation.title}
                                  </span>
                                  <span className="text-[10px] text-emerald-700">
                                    確認 {citation.verifiedDate}
                                  </span>
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {msg.providerLabel && (
                          <p className="text-[11px] text-slate-400">
                            応答エンジン: {msg.providerLabel}
                            {msg.model ? ` (${msg.model})` : ""}
                          </p>
                        )}
                      </article>
                    )}
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(input);
              }}
              className="border-t border-slate-200 p-3 sm:p-4"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="例: 飲料水は1人1日何リットル備蓄すればいい？"
                  disabled={isStreaming}
                  aria-label="防災に関する質問"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={isStreaming || !input.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {isStreaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">送信</span>
                </button>
              </div>
            </form>
          </section>
        </main>

        {kbOpen && (
          <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl lg:sticky lg:top-20 lg:z-0 lg:max-h-[calc(100vh-6rem)] lg:w-96 lg:self-start lg:rounded-2xl lg:border lg:shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  公開情報ナレッジ ({filteredKb.length}件)
                </h2>
                <p className="text-xs text-slate-500">
                  検証済み `.go.jp` 一次情報のみ収録
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKbOpen(false)}
                aria-label="ナレッジパネルを閉じる"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-200 px-4 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  data-testid="kb-search"
                  aria-label="公開ナレッジを検索"
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="キーワードで絞り込み（例: 171, 備蓄, 津波）"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pr-8 pl-8 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-200"
                />
                {kbQuery && (
                  <button
                    type="button"
                    onClick={() => setKbQuery("")}
                    aria-label="検索キーワードをクリア"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-4 py-2.5">
              {CATEGORY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setKbCategory(option.value)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    kbCategory === option.value
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {filteredKb.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-xs text-slate-600">
                  該当する公開情報が見つかりませんでした。キーワードやカテゴリを変えてお試しください。
                </div>
              ) : (
                filteredKb.map((entry) => (
                  <div
                    key={entry.id}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-semibold text-white">
                        {entry.sourceOrg}
                      </span>
                      <span className="text-slate-500">
                        {entry.categoryLabel} ・ {entry.verifiedDate}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {entry.title}
                    </h3>
                    <p className="text-xs text-slate-600">{entry.summary}</p>
                    <div className="flex items-center justify-between pt-1">
                      <a
                        href={entry.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                      >
                        一次情報を見る
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setKbOpen(false);
                          void submitQuestion(`${entry.title}について教えて`);
                        }}
                        className="text-xs font-medium text-slate-700 hover:text-emerald-800"
                      >
                        この項目を質問 →
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
