import { NextRequest } from "next/server";
import { BOUSAI_KB } from "@/data/bousai-kb";
import { filterKbEntries } from "@/lib/kb-filter";
import { KbCategorySchema, type KbCategory } from "@/lib/kb-schema";

export const dynamic = "force-dynamic";

const MAX_KB_QUERY_LENGTH = 200;

export function GET(request: NextRequest) {
  const categoryParam = request.nextUrl.searchParams.get("category");
  const queryParam = request.nextUrl.searchParams.get("q") ?? undefined;

  if (queryParam !== undefined && queryParam.length > MAX_KB_QUERY_LENGTH) {
    return Response.json(
      { error: "検索キーワードは200文字以内で指定してください。" },
      { status: 400 },
    );
  }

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
