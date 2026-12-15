import { describe, expect, it } from "vitest";
import { addBusinessDays, matchCarrier, splitName } from "@/lib/util";
import { submissionSchema } from "@/lib/schema";
import { LOB_DEFS } from "@/lib/lobs";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

describe("helpers", () => {
  it("splits names on the first space", () => {
    expect(splitName("Jane Mary Doe")).toEqual({ firstname: "Jane", lastname: "Mary Doe" });
    expect(splitName("Cher")).toEqual({ firstname: "Cher", lastname: "" });
  });
  it("skips weekends for business days", () => {
    expect(addBusinessDays(new Date("2026-12-18T12:00:00Z"), 2).toISOString().slice(0, 10)).toBe("2026-12-22"); // Fri -> Tue
  });
  it("matches carriers by label or code, ignoring case and punctuation", () => {
    const opts = [{ value: "HAL", label: "Intact Insurance" }];
    expect(matchCarrier("INTACT insurance", opts)?.value).toBe("HAL");
    expect(matchCarrier("hal", opts)?.value).toBe("HAL");
    expect(matchCarrier("Intact Ins", opts)).toBeNull();
  });
});

describe("validation", () => {
  const base = {
    producerEmail: "p@getcertain.ca", clientName: "A B", clientEmail: "a@b.com",
    lines: [{ lobKey: "HOME", lobLabel: "Home", ownerChoice: "self" }], submittedAt: new Date().toISOString(),
  };
  it("accepts a minimal valid payload", () => expect(submissionSchema.safeParse(base).success).toBe(true));
  it("requires at least one line", () => expect(submissionSchema.safeParse({ ...base, lines: [] }).success).toBe(false));
  it("requires client name and email", () => {
    expect(submissionSchema.safeParse({ ...base, clientName: "" }).success).toBe(false);
    expect(submissionSchema.safeParse({ ...base, clientEmail: "nope" }).success).toBe(false);
  });
  it("requires an assign-to email when Assign is chosen", () => {
    const r = submissionSchema.safeParse({ ...base, lines: [{ lobKey: "HOME", lobLabel: "Home", ownerChoice: "assign" }] });
    expect(r.success).toBe(false);
  });
  it("rejects bad months and satisfaction values", () => {
    expect(submissionSchema.safeParse({ ...base, lines: [{ lobKey: "HOME", lobLabel: "Home", renewalMonth: "Smarch" }] }).success).toBe(false);
    expect(submissionSchema.safeParse({ ...base, lines: [{ lobKey: "HOME", lobLabel: "Home", satisfaction: "Meh" }] }).success).toBe(false);
  });
});

describe("LOB config", () => {
  it("has the seven required rows; commercial and personal lines are deals", () => {
    expect(LOB_DEFS.map((d) => d.key)).toEqual(["EANDO", "CGL", "C_AU", "HOME", "AUTO", "GLIF", "OTHER"]);
    expect(LOB_DEFS.filter((d) => d.dealEligible).map((d) => d.key)).toEqual(["EANDO", "CGL", "C_AU", "HOME", "AUTO"]);
    expect(LOB_DEFS.filter((d) => d.team).map((d) => d.team)).toEqual([
      "LOB - Errors and Omissions", "LOB - General Liability", "LOB - Commercial Auto",
    ]);
  });
});

// Acceptance 10 (static part): the token is only read in server-only modules.
describe("token stays on the server", () => {
  const root = path.resolve(__dirname, "..");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      if (["node_modules", ".next", "tests", ".git", "scripts"].includes(f)) continue;
      const p = path.join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) files.push(p);
    }
  };
  walk(root);
  it("only server-only files reference HUBSPOT_PRIVATE_APP_TOKEN", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (src.includes("HUBSPOT_PRIVATE_APP_TOKEN")) {
        expect(src, f).toMatch(/import "server-only"/);
        expect(src, f).not.toMatch(/NEXT_PUBLIC_/);
      }
    }
  });
  it("no client component imports the HubSpot client", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (src.startsWith('"use client"')) expect(src, f).not.toMatch(/lib\/(hubspot|submit|db|carriers|auth)/);
    }
  });
});

describe("copy rules", () => {
  const banned = ["ensure", "crucial", "vital", "nestled", "uncover", "journey", "embark", "unleash", "dive", "world", "delve", "discover", "plethora", "whether", "indulge", "more than just", "not just", "unlock", "unveil", "look no further", "realm", "elevate", "landscape", "navigate", "daunting", "both style", "tapestry", "unique blend", "blend", "enhancing", "game changer", "stand out", "stark", "contrast"];
  const ui = ["components/IntakeForm.tsx", "components/WordsPanel.tsx", "app/page.tsx", "app/signin/page.tsx", "lib/submit.ts", "lib/lobs.ts"]
    .map((f) => readFileSync(path.resolve(__dirname, "..", f), "utf8"));
  it("no em dashes and no banned words in UI or HubSpot-facing copy", () => {
    for (const src of ui) {
      expect(src).not.toContain("—");
      // Only check string literals and JSX text, not identifiers.
      const text = (src.match(/(["'`>])([^"'`<>{}]*?)(\1|<)/g) ?? []).join(" ").toLowerCase();
      for (const w of banned) expect(text, w).not.toMatch(new RegExp(`\\b${w}\\b`));
    }
  });
  it("uses the exact company name", () => {
    for (const src of ui) expect(src).not.toMatch(/AI Insurance Organization/);
  });
});
