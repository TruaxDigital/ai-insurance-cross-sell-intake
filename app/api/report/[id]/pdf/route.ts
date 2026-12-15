import { PersonalizeInput } from "@/lib/report/types";
import { getReport } from "@/lib/report/store";
import { renderReportPdf, reportFileName } from "@/lib/report/pdf";
import { isProvinceCode } from "@/lib/report/options";
import { json, lockProducer, requireStaff } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST so producer details travel in the body, not the URL.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return json({ error: "Sign in with your getcertain.ca account." }, 401);
  const { id } = await ctx.params;
  const report = await getReport(id);
  if (!report || !isProvinceCode(report.province)) return json({ error: "Report not found. Generate it again." }, 404);

  const parsed = PersonalizeInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the producer details." }, 400);
  const producer = lockProducer(parsed.data, staff.email);

  const pdf = await renderReportPdf({
    content: report.content, sector: report.sector, specialty: report.specialty, province: report.province,
    producer, preparedFor: parsed.data.preparedFor,
  });
  const name = reportFileName(report.specialty || report.sector, report.province, producer.name);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
