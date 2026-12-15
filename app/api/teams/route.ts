import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { hubspot } from "@/lib/hubspot";
import { getTeams } from "@/lib/teams";

export const runtime = "nodejs";

export async function GET() {
  if (!(await getStaffSession())) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const teams = await getTeams(hubspot);
    // Names and emails only. Owner IDs stay on the server.
    return NextResponse.json({
      teams: teams.map((t) => ({
        name: t.name,
        label: t.label,
        source: t.source,
        members: t.members.map(({ email, name }) => ({ email, name })),
      })),
    });
  } catch {
    // The form falls back to a typed email when teams can't load.
    return NextResponse.json({ teams: [] });
  }
}
