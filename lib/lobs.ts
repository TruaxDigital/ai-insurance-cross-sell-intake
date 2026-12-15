// Line-of-business definitions shared by the front end and the API.
// To move a personal line to real deals later (Phase 3), flip dealEligible
// and give it a dealRoute. No other code change is needed.

export type LobKey = "EANDO" | "CGL" | "C_AU" | "HOME" | "AUTO" | "GLIF" | "OTHER";

export interface DealRoute {
  pipeline: string;
  dealstage: string;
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
  /** Default task owner, by HubSpot owner name, for task-routed lines. */
  defaultTaskOwner?: "HOME_AUTO" | "GLIF" | "OTHER";
  dealRoute?: DealRoute;
}

/** AI - Commercial New Business Pipeline / New Inquiry. Verified 2026-12-14. */
export const COMMERCIAL_ROUTE: DealRoute = { pipeline: "862371082", dealstage: "1288761182" };

/** Open-stage filter for dedupe: closed stages in the commercial pipeline. */
export const COMMERCIAL_CLOSED_STAGES = ["1288761190", "1288761186"];

export const LOB_DEFS: LobDef[] = [
  {
    key: "EANDO",
    label: "Errors & Omissions",
    dealEligible: true,
    ask: "Do you carry E&O on your business? Who's it with, and when does it renew?",
    hubspotLob: "EANDO",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "CGL",
    label: "Commercial General Liability",
    dealEligible: true,
    ask: "What's your CGL limit, who's it with, and roughly when does it come up for renewal?",
    hubspotLob: "CGL",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "C_AU",
    label: "Commercial Fleet",
    dealEligible: true,
    ask: "How many units on the fleet policy, who's it with, and when's the renewal?",
    hubspotLob: "C/AU",
    dealRoute: COMMERCIAL_ROUTE,
  },
  {
    key: "HOME",
    label: "Home",
    dealEligible: false,
    flag: "Routes as a task, not a deal",
    ask: "Do you own your home? Who's it insured with right now?",
    hubspotLob: "HOME",
    defaultTaskOwner: "HOME_AUTO",
  },
  {
    key: "AUTO",
    label: "Personal Auto",
    dealEligible: false,
    flag: "Routes as a task, not a deal",
    ask: "What's on your personal auto policy, and when does it renew?",
    hubspotLob: "AUTO",
    defaultTaskOwner: "HOME_AUTO",
  },
  {
    key: "GLIF",
    label: "Group Benefits",
    dealEligible: false,
    flag: "Routes as a task, not a deal",
    ask: "Do you offer group benefits to your team? Who runs that plan?",
    hubspotLob: "GLIF",
    defaultTaskOwner: "GLIF",
  },
  {
    key: "OTHER",
    label: "Other",
    dealEligible: false,
    isOther: true,
    flag: "Routes as a task for manual review",
    ask: "Anything else on the account I should know about? Bonds, umbrella, specialty lines?",
    hubspotLob: null,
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
export const DEAL_SOURCE = "Cross Sell - Producer Referral";
