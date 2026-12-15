// Shared options for the industry report form. Safe to import on client and server.

// Mirrors the HubSpot company property `industry_sector` (verified 2026-12-14).
export const INDUSTRY_SECTORS = [
  "Accommodation and food services",
  "Administrative and support and waste management and remediation services",
  "Agriculture",
  "Arts, entertainment and recreation",
  "Construction",
  "Educational services",
  "Finance and insurance",
  "Health care and social assistance",
  "Information",
  "Management of companies and enterprises",
  "Manufacturing",
  "Mining and oil and gas extraction",
  "Other services except public administration",
  "Professional, scientific and technical services",
  "Public administration",
  "Real estate and rental and leasing",
  "Retail trade",
  "Transportation and warehousing",
  "Utilities",
  "Wholesale trade",
] as const;

// Ai Insurance Organization operates in every province except Quebec.
// Quebec is left out on purpose. Do not add it.
export const PROVINCES = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  ON: "Ontario",
  PE: "Prince Edward Island",
  SK: "Saskatchewan",
} as const;

export type ProvinceCode = keyof typeof PROVINCES;

export function isProvinceCode(v: string): v is ProvinceCode {
  return Object.prototype.hasOwnProperty.call(PROVINCES, v);
}

export const REPORT_YEAR = 2026;
