import type { KbCategory, KbEntry } from "@/lib/kb-schema";
import { retrieveRelevantEntries } from "@/lib/retriever";

export interface KbFilterOptions {
  readonly category?: KbCategory | "all";
  readonly query?: string;
}

export function filterKbEntries(
  entries: readonly KbEntry[],
  options: KbFilterOptions = {},
): readonly KbEntry[] {
  let filtered = entries;

  if (options.category && options.category !== "all") {
    filtered = filtered.filter((entry) => entry.category === options.category);
  }

  const trimmedQuery = options.query?.trim();
  if (trimmedQuery && trimmedQuery.length > 0) {
    filtered = retrieveRelevantEntries(
      trimmedQuery,
      filtered,
      filtered.length,
    ).map((hit) => hit.entry);
  }

  return filtered;
}
