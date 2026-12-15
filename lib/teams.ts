import type { HubSpotApi, HubSpotTeam, Owner } from "./hubspot";
import { loadOwners, type OwnerDirectory } from "./owners";
import { LOB_TEAMS } from "./roster";

// Who can take a handoff, by LOB team. HubSpot Teams win; the roster in
// lib/roster.ts covers any team not yet built in HubSpot.

export interface TeamMember {
  ownerId: string;
  email: string;
  name: string;
}

export interface TeamInfo {
  name: string;
  label: string;
  source: "hubspot" | "roster";
  members: TeamMember[];
}

const TTL_MS = 10 * 60 * 1000;
let cache: { at: number; teams: TeamInfo[] } | null = null;

export function clearTeamCache() {
  cache = null;
}

const toMember = (o: Owner): TeamMember => ({
  ownerId: o.id,
  email: o.email.toLowerCase(),
  name: `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim() || o.email,
});

const byName = (a: TeamMember, b: TeamMember) => a.name.localeCompare(b.name);

export function buildTeams(dir: OwnerDirectory, apiTeams: HubSpotTeam[] | null): TeamInfo[] {
  const owners = dir.all().filter((o) => o.email);
  return LOB_TEAMS.map((t) => {
    // 1. Owners API: each owner lists its teams.
    let members = owners.filter((o) => o.teams?.some((x) => x.name === t.name));
    // 2. Teams API, when the token has settings.users.teams.read.
    if (!members.length && apiTeams) {
      const team = apiTeams.find((x) => x.name === t.name);
      if (team) {
        const ids = new Set([...team.userIds, ...(team.secondaryUserIds ?? [])].map(String));
        members = owners.filter((o) => o.userId !== undefined && ids.has(String(o.userId)));
      }
    }
    if (members.length) {
      return { name: t.name, label: t.label, source: "hubspot" as const, members: members.map(toMember).sort(byName) };
    }
    // 3. Roster fallback, matched to owners by name.
    const seen = new Set<string>();
    const rosterMembers: TeamMember[] = [];
    for (const n of t.members) {
      const o = dir.byName(n);
      if (o?.email && !seen.has(o.id)) {
        seen.add(o.id);
        rosterMembers.push(toMember(o));
      }
    }
    return { name: t.name, label: t.label, source: "roster" as const, members: rosterMembers.sort(byName) };
  });
}

export async function getTeams(api: HubSpotApi, now = Date.now()): Promise<TeamInfo[]> {
  if (cache && now - cache.at < TTL_MS) return cache.teams;
  const dir = await loadOwners(api, now);
  const needApi = !dir.all().some((o) => o.teams?.some((x) => x.name.startsWith("LOB - ")));
  let apiTeams: HubSpotTeam[] | null = null;
  if (needApi && api.listTeams) {
    try {
      apiTeams = await api.listTeams();
    } catch {
      apiTeams = null; // missing scope: fall back to the roster
    }
  }
  const teams = buildTeams(dir, apiTeams);
  cache = { at: now, teams };
  return teams;
}
