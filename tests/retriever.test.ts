import { describe, expect, it } from "vitest";
import { BOUSAI_KB } from "@/data/bousai-kb";
import { retrieveRelevantEntries } from "@/lib/retriever";

describe("retrieveRelevantEntries", () => {
  it("retrieves stockpile entry for water and food questions", () => {
    const hits = retrieveRelevantEntries(
      "水や食料は何日分備蓄すればいい？",
      BOUSAI_KB,
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.entry.id).toBe("kantei-stockpile");
    expect(hits[0]?.entry.sourceUrl).toContain("www.kantei.go.jp");
  });

  it("retrieves 171 safety confirmation entry for dial 171 queries", () => {
    const hits = retrieveRelevantEntries(
      "災害用伝言ダイヤル171の体験利用日はいつ？",
      BOUSAI_KB,
    );
    expect(hits[0]?.entry.id).toBe("kantei-safety-171");
  });

  it("retrieves alert level entry for level 4 vs 5 questions", () => {
    const hits = retrieveRelevantEntries(
      "警戒レベル4と5の違いを教えて",
      BOUSAI_KB,
    );
    expect(hits[0]?.entry.id).toBe("jma-alert-levels");
    expect(hits[0]?.entry.sourceOrg).toBe("気象庁");
  });

  it("retrieves Nankai Trough entry for temporary information queries", () => {
    const hits = retrieveRelevantEntries(
      "南海トラフ地震臨時情報の4種類とは？",
      BOUSAI_KB,
    );
    expect(hits[0]?.entry.id).toBe("kantei-nankai");
  });

  it("retrieves tsunami entry for tsunami warning questions", () => {
    const hits = retrieveRelevantEntries(
      "津波警報が出たらどう行動すべき？",
      BOUSAI_KB,
    );
    expect(hits[0]?.entry.id).toBe("jma-tsunami");
  });

  it("returns empty array for unrelated chitchat queries", () => {
    const hits = retrieveRelevantEntries("今日のランチのおすすめパスタは？", BOUSAI_KB);
    expect(hits).toEqual([]);
  });

  it("respects requested result limit", () => {
    const hits = retrieveRelevantEntries("地震 津波 避難", BOUSAI_KB, 2);
    expect(hits.length).toBeLessThanOrEqual(2);
  });
});
