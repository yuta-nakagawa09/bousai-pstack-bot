import { NextRequest } from "next/server";
import { BOUSAI_KB } from "@/data/bousai-kb";
import { filterKbEntries } from "@/lib/kb-filter";
import { KbCategorySchema, type KbCategory } from "@/lib/kb-schema";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const categoryParam = request.nextUrl.searchParams.get("category");
  const queryParam = request.nextUrl.searchParams.get("q") ?? undefined;

  let category: KbCategory | "all" | undefined;
  if (categoryParam && categoryParam !== "all") {
    const parsedCategory = KbCategorySchema.safeParse(categoryParam);
    if (!parsedCategory.success) {
      return Response.json(
        { error: "Invalid category parameter" },
        { status: 400 },
      );
    }
    category = parsedCategory.data;
  }

  const entries = filterKbEntries(BOUSAI_KB, { category, query: queryParam });

  return Response.json({
    count: entries.length,
    entries,
  });
}
