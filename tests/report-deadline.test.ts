import { describe, expect, it, vi } from "vitest";

// A stream that only ends when the request's abort signal fires.
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        stream: (_p: unknown, opts: { signal: AbortSignal }) => ({
          finalMessage: () =>
            new Promise((_, reject) =>
              opts.signal.addEventListener("abort", () => reject(Object.assign(new Error("Request was aborted."), { name: "APIUserAbortError" }))),
            ),
        }),
        parse: (_p: unknown, opts: { signal: AbortSignal }) =>
          new Promise((_, reject) =>
            opts.signal.addEventListener("abort", () => reject(Object.assign(new Error("Request was aborted."), { name: "APIUserAbortError" }))),
          ),
      },
    };
  },
}));

process.env.ANTHROPIC_API_KEY = "test";
const { runResearch, writeReportContent, ReportGenerationError } = await import("@/lib/report/research");

describe("report step deadlines", () => {
  it("research stops at its deadline with a plain error", async () => {
    const p = runResearch("Construction", "", "ON", Date.now() + 1_100);
    await expect(p).rejects.toBeInstanceOf(ReportGenerationError);
    await expect(p).rejects.toThrow(/took too long/);
  });

  it("writing stops at its deadline with a plain error", async () => {
    const p = writeReportContent("Construction", "", "ON", "notes", [], Date.now() + 1_100);
    await expect(p).rejects.toThrow(/took too long/);
  });
});
