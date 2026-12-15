import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PROVINCES } from "@/lib/report/options";
import { ReportContent, AttachInput } from "@/lib/report/types";
import { findCopyIssues, normalizeContent, normalizeText } from "@/lib/report/copy-rules";
import { cacheKey } from "@/lib/report/store";
import { enforceSources } from "@/lib/report/research";
import { renderReportPdf } from "@/lib/report/pdf";
import { formatPhone } from "@/lib/report/hubspot";

const sample = ReportContent.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "fixtures/report-sample-gc-on.json"), "utf8")));

describe("industry report", () => {
  it("never offers Quebec", () => {
    expect(Object.keys(PROVINCES)).not.toContain("QC");
    expect(Object.values(PROVINCES).join(" ")).not.toMatch(/Qu[eé]bec/);
  });

  it("cache key ignores case and punctuation in the specialty", () => {
    expect(cacheKey("Construction", "Roofing  Contractors!", "ON")).toBe(cacheKey("Construction", "roofing contractors", "ON"));
    expect(cacheKey("Construction", "", "ON")).not.toBe(cacheKey("Construction", "", "BC"));
  });

  it("normalizes dashes, ellipses and the company name", () => {
    expect(normalizeText("Costs rose — fast")).toBe("Costs rose, fast");
    expect(normalizeText("25–50%")).toBe("25 to 50%");
    expect(normalizeText("AI Insurance Organization helps")).toBe("Ai Insurance Organization helps");
    expect(normalizeText("Wait...")).toBe("Wait.");
  });

  it("flags banned words, including inflections", () => {
    const bad = { ...sample, summary: "We help you navigate a shifting landscape and ensure coverage." };
    const issues = findCopyIssues(bad).join(" ");
    expect(issues).toMatch(/navigate/);
    expect(issues).toMatch(/landscape/);
    expect(issues).toMatch(/ensure/);
    expect(findCopyIssues({ ...sample, summary: "It ensures nothing." }).join(" ")).toMatch(/ensure/);
  });

  it("sample content passes every copy rule", () => {
    expect(findCopyIssues(normalizeContent(sample))).toEqual([]);
  });

  it("drops sources not found in research and downgrades unsupported reported claims", () => {
    const catalog = [{ url: sample.sources[0].url, title: "x", pageAge: null }];
    const out = enforceSources(sample, catalog);
    expect(out.sources.map((s) => s.id)).toEqual([1]);
    const ledcor = out.claimExamples.find((c) => c.title.startsWith("Scratched"))!;
    expect(ledcor.kind).toBe("illustrative");
    expect(ledcor.cost).not.toMatch(/\$/);
    expect(out.issues.every((i) => i.sourceIds.every((id) => id === 1))).toBe(true);
  });

  it("attach requires approval and a target", () => {
    const producer = { name: "A", email: "a@getcertain.ca" };
    expect(AttachInput.safeParse({ producer, contactEmail: "x@y.com", approved: false }).success).toBe(false);
    expect(AttachInput.safeParse({ producer, approved: true }).success).toBe(false);
    expect(AttachInput.safeParse({ producer, dealId: "123", approved: true }).success).toBe(true);
  });

  it("formats HubSpot phone numbers", () => {
    expect(formatPhone("+16479076740")).toBe("(647) 907-6740");
    expect(formatPhone("+917400114481")).toBe("+917400114481");
  });

  it("renders a branded PDF", async () => {
    const pdf = await renderReportPdf({
      content: sample, sector: "Construction", specialty: "General contractors", province: "ON",
      producer: { name: "ZZTEST Producer", email: "zztest@getcertain.ca", phone: "(416) 555-0100", title: "" },
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(50_000);
  }, 30_000);
});
