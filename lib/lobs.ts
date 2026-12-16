// Line-of-business definitions shared by the front end and the API.
// Routing: commercial lines are deals owned by the producer or a team member,
// personal lines are deals for the personal lines lead, Group and Life goes to
// the group benefits lead. Team names live in lib/roster.ts.

export type LobKey = "EANDO" | "CGL" | "C_AU" | "HOME" | "AUTO" | "GLIF" | "OTHER";

/** Values of the deal property type_contact_ this tool writes. Verified 2026-12-16. */
export type HubspotContactType = "Commercial" | "Personal";

/** Deal property division, same on every intake deal. Verified 2026-12-16. */
export const DEAL_DIVISION = "Ai Insurance Organization";
/** Deal property department, same on every intake deal. Verified 2026-12-16. */
export const DEAL_DEPARTMENT = "Ai Insurance Organization";

export interface DealRoute {
  pipeline: string;
  dealstage: string;
  /** Closed stages in this pipeline, left out of the dedupe search. */
  closedStages: string[];
}

export interface LobDef {
  key: LobKey;
  label: string;
  dealEligible: boolean;
  isOther?: boolean;
  flag?: string;
  ask: string;
  /** Internal value of the HubSpot deal property line_of_business. Verified 2026-12-14. */
  hubspotLob: string | null;
  /**
   * Internal value of the deal property type_contact_ ("Type Contact (Revised)").
   * "Commercial" shows as "Commercial Lead", "Personal" as "Personal Lead". Verified 2026-12-16.
   */
  hubspotContactType: HubspotContactType | null;
  /** Default task owner, by HubSpot owner name, for task-routed lines. */
  defaultTaskOwner?: "OTHER";
  /** Lines that always go to one specialist, whoever logs them. */
  fixedOwner?: "PERSONAL" | "GLIF";
  /** HubSpot Team (see lib/roster.ts) whose producers can take a handoff. */
  team?: string;
  dealRoute?: DealRoute;
}

/** AI - Commercial New Business Pipeline / New Inquiry. Verified 2026-12-14. */
export const COMMERCIAL_ROUTE: DealRoute = {
  pipeline: "862371082",
  dealstage: "1288761182",
  closedStages: ["1288761190", "1288761186"],
};

/** AI - Personal New Business Pipeline / Cross-Sell Opportunity. Verified 2026-12-15. */
export const PERSONAL_ROUTE: DealRoute = {
  pipeline: "915489373",
  dealstage: "1395821479",
  closedStages: ["1392987961", "1392987962"],
};

export const LOB_DEFS: LobDef[] = [
  {
    key: "EANDO",
    label: "Errors & Omissions",
    dealEligible: true,
    ask: "Do you carry E&O on your business? Who's it with, and when does it renew?",
    hubspotLob: "EANDO",
    hubspotContactType: "Commercial",
    team: "LOB - Errors and Omissions",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "CGL",
    label: "Commercial General Liability",
    dealEligible: true,
    ask: "What's your CGL limit, who's it with, and roughly when does it come up for renewal?",
    hubspotLob: "CGL",
    hubspotContactType: "Commercial",
    team: "LOB - General Liability",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "C_AU",
    label: "Commercial Fleet",
    dealEligible: true,
    ask: "How many units on the fleet policy, who's it with, and when's the renewal?",
    hubspotLob: "C/AU",
    hubspotContactType: "Commercial",
    team: "LOB - Commercial Auto",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "HOME",
    label: "Home",
    dealEligible: true,
    flag: "Personal pipeline, Cross-Sell Opportunity",
    ask: "Do you own your home? Who's it insured with right now?",
    hubspotLob: "HOME",
    hubspotContactType: "Personal",
    fixedOwner: "PERSONAL",
    dealRoute: PERSONAL_ROUTE,
  },
  {
    key: "AUTO",
    label: "Personal Auto",
    dealEligible: true,
    flag: "Personal pipeline, Cross-Sell Opportunity",
    ask: "What's on your personal auto policy, and when does it renew?",
    hubspotLob: "AUTO",
    hubspotContactType: "Personal",
    fixedOwner: "PERSONAL",
    dealRoute: PERSONAL_ROUTE,
  },
  {
    key: "GLIF",
    label: "Group Benefits",
    // A deal once GLIF_PIPELINE_ID and GLIF_STAGE_ID are set on the server, a task until then.
    dealEligible: false,
    flag: "Group and Life, goes to the group benefits lead",
    ask: "Do you offer group benefits to your team? Who runs that plan?",
    hubspotLob: "GLIF",
    hubspotContactType: "Commercial",
    fixedOwner: "GLIF",
  },
  {
    key: "OTHER",
    label: "Other",
    dealEligible: false,
    isOther: true,
    flag: "Routes as a task for manual review",
    ask: "Anything else on the account I should know about? Bonds, umbrella, specialty lines?",
    hubspotLob: null,
    hubspotContactType: null,
    defaultTaskOwner: "OTHER",
  },
];

export const LOB_BY_KEY: Record<LobKey, LobDef> = Object.fromEntries(
  LOB_DEFS.map((d) => [d.key, d]),
) as Record<LobKey, LobDef>;

export const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;
export type MonthShort = (typeof MONTHS_SHORT)[number];

/** HubSpot renewal_month stores full month names. Verified 2026-12-14. */
export const MONTH_TO_HUBSPOT: Record<MonthShort, string> = {
  Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June",
  Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December",
};

export const SATISFACTION_OPTIONS = [
  "Actively Looking",
  "Open to a Quote",
  "Happy - Logging Only",
] as const;
export type Satisfaction = (typeof SATISFACTION_OPTIONS)[number];

export const CROSS_SELL_STATUS_INITIAL = "Assigned - Awaiting Pickup";
/** Contact Lead Source for new contacts. Deal Source syncs from it in HubSpot. */
export const LEAD_SOURCE = "Cross Sell - Producer Referral";
