import { beforeEach, describe, expect, it } from "vitest";
import { buildTeams, clearTeamCache, getTeams } from "@/lib/teams";
import { clearOwnerCache, loadOwners } from "@/lib/owners";
import type { Owner } from "@/lib/hubspot";
import { makeFakeHubspot, OWNERS } from "./fakeHubspot";

beforeEach(() => {
  clearOwnerCache();
  clearTeamCache();
});

const team = (name: string) => [{ id: "1", name, primary: true }];

describe("LOB teams", () => {
  it("uses HubSpot team membership from the owners API when the team exists", async () => {
    const owners: Owner[] = [
      { id: "1", email: "a@getcertain.ca", firstName: "Ann", lastName: "A", teams: team("LOB - General Liability") },
      { id: "2", email: "b@getcertain.ca", firstName: "Ben", lastName: "B", teams: [] },
    ];
    const { api } = makeFakeHubspot({ owners });
    const gl = (await getTeams(api)).find((t) => t.name === "LOB - General Liability")!;
    expect(gl.source).toBe("hubspot");
    expect(gl.members.map((m) => m.email)).toEqual(["a@getcertain.ca"]);
  });

  it("uses the teams API (userIds) when owners carry no LOB teams", async () => {
    const owners: Owner[] = [{ id: "9", userId: 55, email: "c@getcertain.ca", firstName: "Cal", lastName: "C" }];
    const { api } = makeFakeHubspot({ owners });
    api.listTeams = async () => [{ id: "t", name: "LOB - Commercial Auto", userIds: ["55"] }];
    const auto = (await getTeams(api)).find((t) => t.name === "LOB - Commercial Auto")!;
    expect(auto.source).toBe("hubspot");
    expect(auto.members[0].ownerId).toBe("9");
  });

  it("falls back to the roster, matching short names to HubSpot owners", async () => {
    const dir = await loadOwners(makeFakeHubspot({ owners: OWNERS }).api);
    const teams = buildTeams(dir, null);
    const gl = teams.find((t) => t.name === "LOB - General Liability")!;
    expect(gl.source).toBe("roster");
    expect(gl.members.map((m) => m.name)).toContain("Douglas Dombroski"); // roster says "Doug Dombroski"
    expect(gl.members.map((m) => m.name)).toContain("Vivek Patel");
    const bonds = teams.find((t) => t.name === "LOB - Commercial Bonds")!;
    expect(bonds.members.map((m) => m.name)).toContain("Pol Gonzalez Perearnau"); // roster says "Pol Perearnau"
  });

  it("a missing teams scope degrades to the roster instead of failing", async () => {
    const { api } = makeFakeHubspot({ owners: OWNERS });
    api.listTeams = async () => {
      throw new Error("403 MISSING_SCOPES");
    };
    const teams = await getTeams(api);
    expect(teams.every((t) => t.source === "roster")).toBe(true);
  });
});
