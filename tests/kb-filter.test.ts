import { describe, expect, it } from "vitest";
import { BOUSAI_KB } from "@/data/bousai-kb";
import { filterKbEntries } from "@/lib/kb-filter";

describe("filterKbEntries", () => {
  it("returns all entries when no filters are given", () => {
    expect(filterKbEntries(BOUSAI_KB)).toHaveLength(BOUSAI_KB.length);
    expect(filterKbEntries(BOUSAI_KB, { category: "all", query: "   " })).toHaveLength(
      BOUSAI_KB.length,
    );
  });

  it("filters by category only", () => {
    const result = filterKbEntries(BOUSAI_KB, { category: "stockpile" });
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((entry) => entry.category === "stockpile")).toBe(true);
  });

  it("filters by Japanese keyword query using the shared retriever", () => {
    const dialHits = filterKbEntries(BOUSAI_KB, { query: "171" });
    expect(dialHits[0]?.id).toBe("kantei-safety-171");

    const tsunamiHits = filterKbEntries(BOUSAI_KB, { query: "津波" });
    expect(tsunamiHits.some((entry) => entry.id === "jma-tsunami")).toBe(true);
  });

  it("combines category and query filters", () => {
    const matched = filterKbEntries(BOUSAI_KB, {
      category: "communication",
      query: "171",
    });
    expect(matched.map((entry) => entry.id)).toEqual(["kantei-safety-171"]);

    const mismatched = filterKbEntries(BOUSAI_KB, {
      category: "tsunami",
      query: "171",
    });
    expect(mismatched).toEqual([]);
  });

  it("returns empty array for unmatched queries", () => {
    expect(
      filterKbEntries(BOUSAI_KB, { query: "今日のランチのおすすめパスタは？" }),
    ).toEqual([]);
  });
});
