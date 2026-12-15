// LOB teams. HubSpot Teams are the source of truth: when a team with this exact
// name exists in HubSpot, its members are used. Until the HubSpot Team is built,
// the roster below (from the 2027 team roster sheet, Team Roster tab, read
// 2026-12-15) is the fallback. Names are matched to HubSpot owners.

export interface RosterTeam {
  /** Exact HubSpot Team name, per the sheet's "HubSpot Team name" column. */
  name: string;
  /** Short label for the form. */
  label: string;
  members: string[];
}

export const LOB_TEAMS: RosterTeam[] = [
  { name: "LOB - Builders Risk", label: "Builders Risk", members: ["Sam Kotob", "Doug Dombroski", "Edwin Little", "Vivek Patel", "Darlene Embury", "Ali Behnam"] },
  { name: "LOB - Errors and Omissions", label: "Errors and Omissions", members: ["Sam Kotob", "Darlene Embury", "Ali Behnam", "Edwin Little", "Vivek Patel", "Laurie Milligan", "Peter Goyer"] },
  { name: "LOB - Commercial Property", label: "Commercial Property", members: ["Sam Kotob", "Edwin Little", "Peter Hall", "Darlene Embury", "Vivek Patel", "Peter Goyer", "Laurie Milligan"] },
  { name: "LOB - Trucking", label: "Trucking", members: ["Peter Goyer"] },
  { name: "LOB - Commercial Auto", label: "Commercial Auto", members: ["Peter Goyer", "Edwin Little", "Doug Dombroski", "Ali Behnam", "Vivek Patel", "Laurie Milligan"] },
  { name: "LOB - General Liability", label: "General Liability", members: ["Doug Dombroski", "Sam Kotob", "Edwin Little", "Ali Behnam", "Darlene Embury", "Vivek Patel", "Peter Goyer", "Laurie Milligan"] },
  { name: "LOB - Commercial Bonds", label: "Commercial Bonds", members: ["Pol Perearnau", "Samantha Smith", "Omer Alsaheb"] },
  { name: "LOB - Contract Bonds", label: "Contract Bonds", members: ["Omer Alsaheb", "Edwin Little", "Doug Dombroski", "Pol Perearnau"] },
  { name: "LOB - Snow Removal", label: "Snow Removal", members: ["Doug Dombroski", "Edwin Little", "Sam Kotob"] },
  { name: "LOB - Personal Lines", label: "Personal Lines", members: ["Vivek Patel", "Laurie Milligan", "Karen Jones"] },
  { name: "LOB - Estate Bonds", label: "Estate Bonds", members: ["Dustin Sanvido", "Edwin Little"] },
  { name: "LOB - Ai USA", label: "Ai USA", members: ["Dustin Sanvido", "Toni Vrkic"] },
  { name: "LOB - Approved", label: "Approved Casualty and Surety", members: ["Jason Sweet", "Darren Miller", "Pol Perearnau", "Omer Alsaheb"] },
  { name: "LOB - Roofing", label: "Roofing", members: ["Edwin Little", "Sam Kotob", "Peter Goyer"] },
];

export const TEAM_BY_NAME: Record<string, RosterTeam> = Object.fromEntries(LOB_TEAMS.map((t) => [t.name, t]));
