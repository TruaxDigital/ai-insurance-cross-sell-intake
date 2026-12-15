import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { isBookAdmin } from "@/lib/book/config";
import { parseTargetsCsv, TARGET_CSV_HEADER } from "@/lib/book/scorecard";
import { listAllTargets, upsertTargets } from "@/lib/book/store";
import { localParts } from "@/lib/book/time";

export const runtime = "nodejs";

async function admin() {
  const s = await getStaffSession();
  const email = s?.user?.email?.toLowerCase();
  return email && isBookAdmin(email) ? email : null;
}

/** Current targets as CSV, in the same shape the upload takes. Admins only. */
export async function GET(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const year = Number(new URL(req.url).searchParams.get("year")) || localParts(Date.now()).y;
  const rows = await listAllTargets(year);
  const csv = [TARGET_CSV_HEADER, ...rows.map((r) => [r.ownerEmail, r.month.slice(0, 7), r.gwp, r.newBusiness, r.newPolicies, r.leads].join(","))].join("\n");
  return new NextResponse(csv + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="targets-${year}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Upload. Body is the CSV text. Nothing saves unless every row is valid. */
export async function POST(req: Request) {
  const by = await admin();
  if (!by) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const text = await req.text();
  if (text.length > 500_000) return NextResponse.json({ ok: false, errors: ["The file is too large."] }, { status: 413 });
  const { rows, errors } = parseTargetsCsv(text);
  if (errors.length) return NextResponse.json({ ok: false, errors }, { status: 400 });
  const saved = await upsertTargets(rows, by);
  return NextResponse.json({ ok: true, saved, producers: new Set(rows.map((r) => r.ownerEmail)).size });
}
