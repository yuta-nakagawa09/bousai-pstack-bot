import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  applyOpenRouterRequestTransform,
  resolveProvider,
} from "@/lib/llm-provider";

describe("resolveProvider", () => {
  it("falls back to local-rag when no API keys are configured", () => {
    const provider = resolveProvider({});
    expect(provider.mode).toBe("local-rag");
    expect(provider.modelId).toBe("deterministic-rag-v1");
  });

  it("prioritizes gemini > groq > openrouter automatically", () => {
    const withAll = resolveProvider({
      GOOGLE_GENERATIVE_AI_API_KEY: "g-key",
      GROQ_API_KEY: "q-key",
      OPENROUTER_API_KEY: "o-key",
    });
    expect(withAll.mode).toBe("gemini");
    expect(withAll.modelId).toBe(DEFAULT_GEMINI_MODEL);

    const withoutGemini = resolveProvider({
      GROQ_API_KEY: "q-key",
      OPENROUTER_API_KEY: "o-key",
    });
    expect(withoutGemini.mode).toBe("groq");
    expect(withoutGemini.modelId).toBe(DEFAULT_GROQ_MODEL);

    const onlyOpenRouter = resolveProvider({
      OPENROUTER_API_KEY: "o-key",
    });
    expect(onlyOpenRouter.mode).toBe("openrouter");
    expect(onlyOpenRouter.modelId).toBe(DEFAULT_OPENROUTER_MODEL);
  });

  it("honors explicit LLM_PROVIDER override and custom model IDs", () => {
    const groqOverride = resolveProvider({
      GOOGLE_GENERATIVE_AI_API_KEY: "g-key",
      GROQ_API_KEY: "q-key",
      GROQ_MODEL: "custom-groq-free",
      LLM_PROVIDER: "groq",
    });
    expect(groqOverride.mode).toBe("groq");
    expect(groqOverride.modelId).toBe("custom-groq-free");

    const localOverride = resolveProvider({
      GOOGLE_GENERATIVE_AI_API_KEY: "g-key",
      LLM_PROVIDER: "local-rag",
    });
    expect(localOverride.mode).toBe("local-rag");
  });

  it("falls back safely to local-rag if explicit override lacks its API key", () => {
    const missingKey = resolveProvider({
      LLM_PROVIDER: "gemini",
      GROQ_API_KEY: "q-key",
    });
    expect(missingKey.mode).toBe("local-rag");
  });
});

describe("applyOpenRouterRequestTransform", () => {
  it("caps reasoning effort to low and excludes reasoning text while preserving existing fields", () => {
    const transformed = applyOpenRouterRequestTransform({
      model: "openrouter/free",
      max_tokens: 2048,
      temperature: 0.2,
    });
    expect(transformed).toEqual({
      model: "openrouter/free",
      max_tokens: 2048,
      temperature: 0.2,
      reasoning: { effort: "low", exclude: true },
    });
  });
});
