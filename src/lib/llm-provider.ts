import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

export type ProviderMode = "gemini" | "groq" | "openrouter" | "local-rag";

export type ProviderResolution =
  | {
      readonly mode: "gemini";
      readonly modelId: string;
      readonly label: string;
      readonly createModel: () => LanguageModel;
    }
  | {
      readonly mode: "groq";
      readonly modelId: string;
      readonly label: string;
      readonly createModel: () => LanguageModel;
    }
  | {
      readonly mode: "openrouter";
      readonly modelId: string;
      readonly label: string;
      readonly createModel: () => LanguageModel;
    }
  | {
      readonly mode: "local-rag";
      readonly modelId: "deterministic-rag-v1";
      readonly label: string;
    };

export type EnvRecord = Readonly<Record<string, string | undefined>>;

function readEnv(env: EnvRecord, key: string): string | undefined {
  const value = env[key]?.trim();
  return value && value.length > 0 ? value : undefined;
}

function makeLocalRag(): ProviderResolution {
  return {
    mode: "local-rag",
    modelId: "deterministic-rag-v1",
    label: "公開ナレッジ直接検索モード (APIキー不要)",
  };
}

function makeGemini(apiKey: string, env: EnvRecord): ProviderResolution {
  const modelId = readEnv(env, "GEMINI_MODEL") ?? DEFAULT_GEMINI_MODEL;
  return {
    mode: "gemini",
    modelId,
    label: "Google Gemini 無料枠",
    createModel: () => createGoogleGenerativeAI({ apiKey })(modelId),
  };
}

function makeGroq(apiKey: string, env: EnvRecord): ProviderResolution {
  const modelId = readEnv(env, "GROQ_MODEL") ?? DEFAULT_GROQ_MODEL;
  return {
    mode: "groq",
    modelId,
    label: "Groq 無料枠",
    createModel: () =>
      createOpenAICompatible({
        name: "groq",
        baseURL: "https://api.groq.com/openai/v1",
        apiKey,
      }).chatModel(modelId),
  };
}

export function applyOpenRouterRequestTransform(
  body: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...body,
    reasoning: { effort: "low", exclude: true },
  };
}

function makeOpenRouter(apiKey: string, env: EnvRecord): ProviderResolution {
  const modelId = readEnv(env, "OPENROUTER_MODEL") ?? DEFAULT_OPENROUTER_MODEL;
  return {
    mode: "openrouter",
    modelId,
    label: "OpenRouter 無料モデル",
    createModel: () =>
      createOpenAICompatible({
        name: "openrouter",
        baseURL: "https://openrouter.ai/api/v1",
        apiKey,
        headers: {
          "HTTP-Referer": "https://bousai-pstack-bot.vercel.app",
          "X-Title": "Bousai Navi Bot",
        },
        transformRequestBody: applyOpenRouterRequestTransform,
      }).chatModel(modelId),
  };
}

export function resolveProvider(env: EnvRecord = process.env): ProviderResolution {
  const override = readEnv(env, "LLM_PROVIDER")?.toLowerCase();
  const geminiKey = readEnv(env, "GOOGLE_GENERATIVE_AI_API_KEY");
  const groqKey = readEnv(env, "GROQ_API_KEY");
  const openRouterKey = readEnv(env, "OPENROUTER_API_KEY");

  if (override === "local-rag") {
    return makeLocalRag();
  }
  if (override === "gemini") {
    return geminiKey ? makeGemini(geminiKey, env) : makeLocalRag();
  }
  if (override === "groq") {
    return groqKey ? makeGroq(groqKey, env) : makeLocalRag();
  }
  if (override === "openrouter") {
    return openRouterKey ? makeOpenRouter(openRouterKey, env) : makeLocalRag();
  }

  if (geminiKey) {
    return makeGemini(geminiKey, env);
  }
  if (groqKey) {
    return makeGroq(groqKey, env);
  }
  if (openRouterKey) {
    return makeOpenRouter(openRouterKey, env);
  }

  return makeLocalRag();
}
