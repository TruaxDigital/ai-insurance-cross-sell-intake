import { GenerateInput } from "@/lib/report/types";
import { cacheKey, findCached, saveReport } from "@/lib/report/store";
import { generateReportContent, ReportGenerationError } from "@/lib/report/research";
import { json, producerDefaults, requireStaff } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Web research plus writing takes 1 to 3 minutes. Needs a Vercel plan that allows 300s.
export const maxDuration = 300;

export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff) return json({ error: "Sign in with your getcertain.ca account." }, 401);

  const parsed = GenerateInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the form." }, 400);
  const { sector, specialty, province, forceRefresh } = parsed.data;
  const key = cacheKey(sector, specialty, province);

  const producer = await producerDefaults(staff.email, staff.name);
  try {
    if (!forceRefresh) {
      const hit = await findCached(key);
      if (hit) return json({ report: hit, cached: true, producer });
    }
    const { content, copyWarnings, model } = await generateReportContent(sector, specialty, province);
    const report = await saveReport({ cacheKey: key, sector, specialty, province, content, copyWarnings, model }, staff.email);
    return json({ report, cached: false, producer });
  } catch (e) {
    const msg = e instanceof ReportGenerationError ? e.message : "Report generation failed. Try again in a minute.";
    console.error("report.generate", e);
    return json({ error: msg }, 502);
  }
}
