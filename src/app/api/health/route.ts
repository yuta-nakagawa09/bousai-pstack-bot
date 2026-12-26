import { BOUSAI_KB } from "@/data/bousai-kb";
import { OFFICIAL_DOMAINS } from "@/lib/kb-schema";
import { resolveProvider } from "@/lib/llm-provider";

export const dynamic = "force-dynamic";

export function GET() {
  const provider = resolveProvider();
  return Response.json({
    status: "ok",
    mode: provider.mode,
    model: provider.modelId,
    providerLabel: provider.label,
    kbCount: BOUSAI_KB.length,
    verifiedDomains: OFFICIAL_DOMAINS,
  });
}
