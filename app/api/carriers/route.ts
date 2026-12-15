import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { getCarriers } from "@/lib/carriers";

export const runtime = "nodejs";

export async function GET() {
  if (!(await getStaffSession())) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const carriers = await getCarriers();
    return NextResponse.json({ carriers: carriers.map((c) => c.label) });
  } catch {
    // The form still works with free text when the list can't load.
    return NextResponse.json({ carriers: [] });
  }
}
