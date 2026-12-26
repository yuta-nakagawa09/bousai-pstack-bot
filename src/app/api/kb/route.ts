import { NextRequest } from "next/server";
import { BOUSAI_KB } from "@/data/bousai-kb";
import { KbCategorySchema } from "@/lib/kb-schema";
import { retrieveRelevantEntries } from "@/lib/retriever";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const categoryParam = request.nextUrl.searchParams.get("category");
  const queryParam = request.nextUrl.searchParams.get("q")?.trim();

  let entries = BOUSAI_KB;

  if (categoryParam && categoryParam !== "all") {
    const parsedCategory = KbCategorySchema.safeParse(categoryParam);
    if (!parsedCategory.success) {
      return Response.json(
        { error: "Invalid category parameter" },
        { status: 400 },
      );
    }
    entries = entries.filter((entry) => entry.category === parsedCategory.data);
  }

  if (queryParam && queryParam.length > 0) {
    entries = retrieveRelevantEntries(queryParam, entries, entries.length).map(
      (hit) => hit.entry,
    );
  }

  return Response.json({
    count: entries.length,
    entries,
  });
}
