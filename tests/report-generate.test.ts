import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/report-sample-gc-on.json";

const staff = vi.fn();
const runResearch = vi.fn();
const writeReportContent = vi.fn();

vi.mock("@/lib/db", () => ({ getSql: () => null })); // in-memory store
vi.mock("@/lib/report/service", () => ({
  requireStaff: () => staff(),
  producerDefaults: async (email: string) => ({ name: "P", email, phone: "", title: "" }),
  json: (body: unknown, status = 200) => Response.json(body, { status }),
}));
vi.mock("@/lib/report/research", async () => {
  class ReportGenerationError extends Error {}
  return {
    ReportGenerationError,
    runResearch: (...a: unknown[]) => runResearch(...a),
    writeReportContent: (...a: unknown[]) => writeReportContent(...a),
  };
});

const { POST } = await import("@/app/api/report/generate/route");
const { ReportGenerationError } = await import("@/lib/report/research");
const post = (body: unknown) => new Request("http://x/api/report/generate", { method: "POST", body: JSON.stringify(body) });
const base = { sector: "Construction", specialty: "roofers", province: "ON" };

describe("/api/report/generate two-step flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    staff.mockResolvedValue({ email: "a@getcertain.ca", name: "A" });
    runResearch.mockResolvedValue({ notes: "notes", sources: [{ url: "https://x.ca", title: "X", pageAge: null }] });
    writeReportContent.mockResolvedValue({ content: (fixture as { content?: unknown }).content ?? fixture, copyWarnings: [], model: "m" });
  });

  it("runs research, then writes from the saved draft, then serves the cache", async () => {
    const r1 = await (await POST(post(base))).json();
    expect(r1.step).toBe("research");
    expect(writeReportContent).not.toHaveBeenCalled();

    const r2 = await (await POST(post({ ...base, draftId: r1.draftId }))).json();
    expect(r2.step).toBe("done");
    expect(r2.cached).toBe(false);
    expect(writeReportContent).toHaveBeenCalledWith("Construction", "roofers", "ON", "notes", expect.any(Array));

    const r3 = await (await POST(post(base))).json();
    expect(r3).toMatchObject({ step: "done", cached: true });
    expect(runResearch).toHaveBeenCalledTimes(1);
  });

  it("keeps a draft private to the producer who started it", async () => {
    const r1 = await (await POST(post({ ...base, specialty: "x" }))).json();
    staff.mockResolvedValue({ email: "b@getcertain.ca", name: "B" });
    const res = await POST(post({ ...base, specialty: "x", draftId: r1.draftId }));
    expect(res.status).toBe(404);
  });

  it("returns a readable JSON error when research runs out of time", async () => {
    runResearch.mockRejectedValue(new ReportGenerationError("The research took too long. Try again, or narrow the specialty."));
    const res = await POST(post({ ...base, specialty: "y" }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/took too long/);
  });
});
