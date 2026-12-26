import { BOUSAI_KB } from "../src/data/bousai-kb";
import { KbCollectionSchema, OFFICIAL_DOMAINS } from "../src/lib/kb-schema";

const result = KbCollectionSchema.safeParse(BOUSAI_KB);

if (!result.success) {
  console.error("KB validation failed:");
  console.error(JSON.stringify(result.error.issues, null, 2));
  process.exit(1);
}

const byOrg = new Map<string, number>();
for (const entry of result.data) {
  byOrg.set(entry.sourceOrg, (byOrg.get(entry.sourceOrg) ?? 0) + 1);
}

console.log(
  JSON.stringify(
    {
      status: "ok",
      count: result.data.length,
      allowlistedDomains: OFFICIAL_DOMAINS,
      byOrg: Object.fromEntries(byOrg),
    },
    null,
    2,
  ),
);
