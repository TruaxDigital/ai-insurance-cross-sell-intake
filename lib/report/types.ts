import { z } from "zod";
import { INDUSTRY_SECTORS, isProvinceCode } from "./options";

// ---------- Form input ----------

export const GenerateInput = z.object({
  sector: z.enum(INDUSTRY_SECTORS),
  // Optional niche inside the sector, e.g. "roofing contractors". Part of the cache key.
  specialty: z.string().trim().max(80).optional().default(""),
  province: z.string().refine(isProvinceCode, "Pick a province. Quebec is not available."),
  forceRefresh: z.boolean().optional().default(false),
  // Step 2: write the report from research saved in step 1.
  draftId: z.string().uuid().optional(),
});
export type GenerateInput = z.infer<typeof GenerateInput>;

export const ProducerInput = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().max(40).optional().default(""),
  title: z.string().trim().max(80).optional().default(""),
});
export type ProducerInput = z.infer<typeof ProducerInput>;

export const PersonalizeInput = z.object({
  producer: ProducerInput,
  // Optional cover line, e.g. "Prepared for Northfield Roofing Ltd."
  preparedFor: z.string().trim().max(80).optional().default(""),
});
export type PersonalizeInput = z.infer<typeof PersonalizeInput>;

export const AttachInput = PersonalizeInput.extend({
  contactEmail: z.string().trim().email().optional(),
  dealId: z.string().trim().regex(/^\d+$/).optional(),
  approved: z.literal(true, { message: "Review the report and tick the approval box first." }),
}).refine((v) => v.contactEmail || v.dealId, {
  message: "Give a contact email or a deal ID to attach the report to.",
});
export type AttachInput = z.infer<typeof AttachInput>;

// ---------- Report content (structured output from Claude) ----------
// Keep this schema flat and bounded. It is sent to the API as the JSON schema
// for structured outputs, so stick to features structured outputs supports.

export const ReportContent = z.object({
  headline: z.string().describe("Cover headline, max 9 words, sentence case, no colon."),
  summary: z.string().describe("2 to 3 short sentences that frame the year for this industry and province."),
  issues: z
    .array(
      z.object({
        title: z.string().describe("Max 8 words."),
        detail: z.string().describe("2 to 3 sentences. Concrete. Name the rule, trend or number and where it comes from."),
        whyItMatters: z.string().describe("One sentence on the insurance exposure this creates."),
        sourceIds: z.array(z.number().int()).describe("IDs from the source list that back this item. Empty if none."),
      }),
    )
    .describe("4 to 5 issues for 2026."),
  overlookedCoverages: z
    .array(
      z.object({
        coverage: z.string().describe("Plain coverage name used in Canada."),
        commonAssumption: z.string().describe("What owners often assume is covered, in their words. One sentence."),
        reality: z.string().describe("What actually happens without this coverage. One or two sentences."),
      }),
    )
    .describe("4 to 6 coverages businesses in this industry often forget or misunderstand."),
  claimExamples: z
    .array(
      z.object({
        title: z.string().describe("Max 8 words."),
        kind: z.enum(["reported", "illustrative"]).describe(
          "reported = a real, published case or loss with a source. illustrative = a realistic scenario written for this report.",
        ),
        whatHappened: z.string().describe("2 to 3 sentences."),
        cost: z.string().describe("Cost or outcome. For reported cases only use figures from the source. For illustrative, say 'Costs vary' or give no number."),
        coverageThatResponds: z.string().describe("Which policy would respond, and the gap if it was missing."),
        sourceIds: z.array(z.number().int()),
      }),
    )
    .describe("3 claim examples."),
  recommendedCoverages: z
    .array(
      z.object({
        coverage: z.string(),
        priority: z.enum(["core", "recommended", "consider"]),
        reason: z.string().describe("One sentence on why it matters for this industry."),
      }),
    )
    .describe("5 to 8 coverages, ordered core first."),
  conversationStarters: z
    .array(z.string())
    .describe("3 to 4 short questions the business owner should ask about their current program."),
  sources: z
    .array(
      z.object({
        id: z.number().int(),
        title: z.string(),
        publisher: z.string(),
        url: z.string().describe("Must be a URL that appeared in the research results."),
        published: z.string().describe("Publish or last-updated date as shown on the page, or 'n.d.' if none."),
      }),
    )
    .describe("Every source cited above, numbered from 1."),
});
export type ReportContent = z.infer<typeof ReportContent>;

export type StoredReport = {
  id: string;
  cacheKey: string;
  sector: string;
  specialty: string;
  province: string;
  content: ReportContent;
  model: string;
  copyWarnings: string[];
  createdAt: string;
};
