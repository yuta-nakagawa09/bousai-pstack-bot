import { z } from "zod";

export const OFFICIAL_DOMAINS = [
  "www.kantei.go.jp",
  "www.jma.go.jp",
  "www.bousai.go.jp",
] as const;

export const OfficialDomainSchema = z.enum(OFFICIAL_DOMAINS);

export type OfficialDomain = z.infer<typeof OfficialDomainSchema>;

export const KB_CATEGORIES = [
  "stockpile",
  "earthquake",
  "tsunami",
  "alert-level",
  "evacuation",
  "communication",
  "policy",
] as const;

export const KbCategorySchema = z.enum(KB_CATEGORIES);

export type KbCategory = z.infer<typeof KbCategorySchema>;

export const KB_CATEGORY_LABELS: Readonly<Record<KbCategory, string>> = {
  stockpile: "備蓄・事前準備",
  earthquake: "地震・巨大地震",
  tsunami: "津波",
  "alert-level": "警戒レベル",
  evacuation: "避難行動",
  communication: "安否確認",
  policy: "防災白書・DX",
};

const OfficialUrlSchema = z
  .string()
  .url()
  .refine(
    (raw) => {
      try {
        const parsed = new URL(raw);
        return (
          parsed.protocol === "https:" &&
          (OFFICIAL_DOMAINS as readonly string[]).includes(parsed.hostname)
        );
      } catch {
        return false;
      }
    },
    {
      message: `sourceUrl must use https: and one of the allowlisted official domains (${OFFICIAL_DOMAINS.join(", ")})`,
    },
  );

export const KbEntrySchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9-]+$/, "id must contain only lowercase letters, numbers, and hyphens"),
  category: KbCategorySchema,
  categoryLabel: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  facts: z.array(z.string().min(1)).min(1),
  keywords: z.array(z.string().min(1)).min(2),
  sourceOrg: z.string().min(1),
  sourceTitle: z.string().min(1),
  sourceUrl: OfficialUrlSchema,
  verifiedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "verifiedDate must be YYYY-MM-DD"),
});

export type KbEntry = z.infer<typeof KbEntrySchema>;

export const KbCollectionSchema = z
  .array(KbEntrySchema)
  .min(10)
  .superRefine((entries, ctx) => {
    const ids = new Set<string>();
    const titles = new Set<string>();
    entries.forEach((entry, index) => {
      if (ids.has(entry.id)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: `Duplicate KB entry id: ${entry.id}`,
        });
      }
      ids.add(entry.id);

      if (titles.has(entry.title)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "title"],
          message: `Duplicate KB entry title: ${entry.title}`,
        });
      }
      titles.add(entry.title);
    });
  });

export interface Citation {
  readonly id: string;
  readonly title: string;
  readonly sourceOrg: string;
  readonly sourceTitle: string;
  readonly sourceUrl: string;
  readonly verifiedDate: string;
  readonly categoryLabel: string;
}

export function toCitation(entry: KbEntry): Citation {
  return {
    id: entry.id,
    title: entry.title,
    sourceOrg: entry.sourceOrg,
    sourceTitle: entry.sourceTitle,
    sourceUrl: entry.sourceUrl,
    verifiedDate: entry.verifiedDate,
    categoryLabel: entry.categoryLabel,
  };
}
