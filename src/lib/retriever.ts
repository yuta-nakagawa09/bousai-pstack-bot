import type { KbEntry } from "@/lib/kb-schema";

export interface ScoredKbEntry {
  readonly entry: KbEntry;
  readonly score: number;
}

const STOP_BIGRAMS = new Set([
  "とは",
  "につ",
  "つい",
  "いて",
  "して",
  "くだ",
  "ださ",
  "さい",
  " teach",
  "教え",
  "えて",
  "ます",
  "です",
  "いか",
  "どう",
  "どの",
  "何の",
  "こと",
  "ため",
  "場合",
  "とき",
  "時に",
]);

function normalize(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u3000、。？！?!.,「」『』（）()・:：/／]+/g, " ")
    .trim();
}

function compact(input: string): string {
  return normalize(input).replace(/\s+/g, "");
}

function buildBigrams(text: string): Set<string> {
  const result = new Set<string>();
  const chars = Array.from(compact(text));
  for (let i = 0; i < chars.length - 1; i += 1) {
    const first = chars[i];
    const second = chars[i + 1];
    if (first === undefined || second === undefined) continue;
    const bigram = `${first}${second}`;
    if (!STOP_BIGRAMS.has(bigram)) {
      result.add(bigram);
    }
  }
  return result;
}

function scoreEntry(queryNorm: string, queryCompact: string, queryBigrams: Set<string>, entry: KbEntry): number {
  let score = 0;

  for (const rawKeyword of entry.keywords) {
    const kw = compact(rawKeyword);
    if (!kw) continue;
    if (queryCompact.includes(kw)) {
      score += kw.length >= 4 ? 12 : kw.length >= 2 ? 7 : 4;
    }
  }

  const titleCompact = compact(entry.title);
  if (queryCompact.length >= 2 && titleCompact.includes(queryCompact)) {
    score += 18;
  }

  const categoryCompact = compact(entry.categoryLabel);
  if (categoryCompact && queryCompact.includes(categoryCompact)) {
    score += 8;
  }

  const titleBigrams = buildBigrams(entry.title);
  for (const bg of queryBigrams) {
    if (titleBigrams.has(bg)) {
      score += 3;
    }
  }

  const bodyBigrams = buildBigrams(`${entry.summary} ${entry.facts.join(" ")}`);
  let bodyOverlap = 0;
  for (const bg of queryBigrams) {
    if (bodyBigrams.has(bg)) {
      bodyOverlap += 1;
    }
  }
  score += Math.min(bodyOverlap, 12);

  if (queryNorm.includes("防災") && entry.id === "bousai-whitepaper-r08") {
    score += 2;
  }

  return score;
}

export function retrieveRelevantEntries(
  query: string,
  entries: readonly KbEntry[],
  limit = 3,
): ScoredKbEntry[] {
  const queryNorm = normalize(query);
  const queryCompact = compact(query);
  if (!queryCompact) {
    return [];
  }

  const queryBigrams = buildBigrams(query);

  const scored: ScoredKbEntry[] = [];
  for (const entry of entries) {
    const score = scoreEntry(queryNorm, queryCompact, queryBigrams, entry);
    if (score >= 4) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
