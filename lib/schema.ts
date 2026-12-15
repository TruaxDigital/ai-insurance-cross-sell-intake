import { z } from "zod";
import { MONTHS_SHORT, SATISFACTION_OPTIONS } from "./lobs";

// The submission contract. The front end produces exactly this shape.

const email = z.string().trim().toLowerCase().email("Enter a valid email");

export const lineSchema = z
  .object({
    lobKey: z.enum(["EANDO", "CGL", "C_AU", "HOME", "AUTO", "GLIF", "OTHER"]),
    lobLabel: z.string().trim().min(1).max(120),
    carrier: z.string().trim().max(200).default(""),
    premium: z.union([z.number().nonnegative().finite(), z.literal("")]).default(""),
    exactDate: z
      .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"), z.literal("")])
      .default(""),
    renewalMonth: z.union([z.enum(MONTHS_SHORT), z.literal("")]).default(""),
    satisfaction: z.union([z.enum(SATISFACTION_OPTIONS), z.literal("")]).default(""),
    quoteRequested: z.boolean().default(false),
    ownerChoice: z.enum(["self", "assign"]).default("self"),
    assignedProducerEmail: z.string().trim().toLowerCase().default(""),
    /** HubSpot Team the handoff came from. Needed for Other; implied for team lines. */
    assignedTeam: z.string().trim().max(120).default(""),
    notes: z.string().trim().max(5000).default(""),
  })
  .superRefine((line, ctx) => {
    if (line.ownerChoice === "assign") {
      const ok = z.string().email().safeParse(line.assignedProducerEmail).success;
      if (!ok) {
        ctx.addIssue({
          code: "custom",
          path: ["assignedProducerEmail"],
          message: "Pick the producer to hand this line to",
        });
      }
    }
    if (line.exactDate && Number.isNaN(Date.parse(line.exactDate + "T00:00:00Z"))) {
      ctx.addIssue({ code: "custom", path: ["exactDate"], message: "Not a real date" });
    }
  });

export const submissionSchema = z.object({
  producerEmail: email,
  clientName: z.string().trim().min(1, "Client name is required").max(200),
  clientEmail: email,
  clientCompany: z.string().trim().max(200).default(""),
  lines: z.array(lineSchema).min(1, "Add at least one line of business").max(25),
  submittedAt: z.string().datetime({ offset: true }),
});

export type Submission = z.infer<typeof submissionSchema>;
export type SubmissionLine = z.infer<typeof lineSchema>;

export type LineStatus = "created" | "duplicate" | "error";

export interface LineResult {
  index: number;
  lobKey: string;
  lobLabel: string;
  kind: "deal" | "task";
  status: LineStatus;
  recordId?: string;
  recordUrl?: string;
  warnings: string[];
  error?: string;
}

export interface SubmitResponse {
  ok: boolean;
  submissionId?: string;
  contact?: { id: string; url: string; created: boolean };
  company?: { id: string; url: string; created: boolean };
  lines: LineResult[];
  warnings: string[];
  error?: string;
  fieldErrors?: Record<string, string>;
}

export function flattenIssues(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
