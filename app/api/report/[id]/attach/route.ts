import { AttachInput } from "@/lib/report/types";
import { getReport, logShare } from "@/lib/report/store";
import { renderReportPdf, reportFileName } from "@/lib/report/pdf";
import { isProvinceCode, PROVINCES, REPORT_YEAR } from "@/lib/report/options";
import { createReportNote, dealExists, findContactIdByEmail, HubSpotReportError, lookupProducer, uploadPdf } from "@/lib/report/hubspot";
import { json, lockProducer, requireStaff } from "@/lib/report/service";
import { recordUrl } from "@/lib/hubspot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  if (!staff) return json({ error: "Sign in with your getcertain.ca account." }, 401);
  const { id } = await ctx.params;
  const report = await getReport(id);
  if (!report || !isProvinceCode(report.province)) return json({ error: "Report not found. Generate it again." }, 404);

  const parsed = AttachInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the form." }, 400);
  const input = parsed.data;
  const producer = lockProducer(input, staff.email);

  let contactId: string | null = null;
  let fileId: string | null = null;
  try {
    if (input.contactEmail) {
      contactId = await findContactIdByEmail(input.contactEmail);
      if (!contactId) return json({ error: `No HubSpot contact has the email ${input.contactEmail}. Log them with the intake form first.` }, 404);
    }
    if (input.dealId && !(await dealExists(input.dealId))) return json({ error: `Deal ${input.dealId} was not found in HubSpot.` }, 404);

    const industry = report.specialty || report.sector;
    const where = PROVINCES[report.province];
    const pdf = await renderReportPdf({
      content: report.content, sector: report.sector, specialty: report.specialty, province: report.province,
      producer, preparedFor: input.preparedFor,
    });
    fileId = await uploadPdf(pdf, reportFileName(industry, report.province, producer.name));

    const owner = await lookupProducer(staff.email);
    const body =
      `<p><strong>${REPORT_YEAR} industry report shared</strong>: ${esc(industry)}, ${esc(where)}.</p>` +
      `<p>Prepared by ${esc(producer.name)} (${esc(staff.email)}). Reviewed and approved by the producer before sharing.` +
      `${input.preparedFor ? ` Cover reads "Prepared for ${esc(input.preparedFor)}".` : ""}</p>` +
      `<p>Use it as a conversation starter. General information, not coverage advice. PDF attached.</p>`;
    const noteId = await createReportNote({ bodyHtml: body, fileId, contactId, dealId: input.dealId, ownerId: owner.ownerId });

    await logShare({ reportId: report.id, producerEmail: staff.email, contactId, dealId: input.dealId, noteId, fileId, status: "attached" }).catch(() => {});
    return json({
      ok: true, noteId, fileId,
      contactUrl: contactId ? recordUrl("0-1", contactId) : null,
      dealUrl: input.dealId ? recordUrl("0-3", input.dealId) : null,
    });
  } catch (e) {
    const msg = e instanceof HubSpotReportError ? e.message : "Could not attach the report. Try again.";
    console.error("report.attach", e);
    await logShare({ reportId: report.id, producerEmail: staff.email, contactId, dealId: input.dealId, fileId, status: "failed", error: msg }).catch(() => {});
    return json({ error: msg }, 502);
  }
}
