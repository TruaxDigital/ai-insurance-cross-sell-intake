/** Split "First Middle Last" on the first space: firstname = "First", lastname = "Middle Last". */
export function splitName(full: string): { firstname: string; lastname: string } {
  const clean = full.trim().replace(/\s+/g, " ");
  const i = clean.indexOf(" ");
  if (i === -1) return { firstname: clean, lastname: "" };
  return { firstname: clean.slice(0, i), lastname: clean.slice(i + 1) };
}

/**
 * Add business days (Mon to Fri). No holiday calendar.
 * Returns a Date at 13:00 UTC (9:00 a.m. Eastern in summer, 8:00 a.m. in winter).
 */
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 13));
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface CarrierOption {
  value: string;
  label: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Match free text to a HubSpot insurance_company option by label or internal value. */
export function matchCarrier(input: string, options: CarrierOption[]): CarrierOption | null {
  const n = norm(input);
  if (!n) return null;
  return options.find((o) => norm(o.label) === n || norm(o.value) === n) ?? null;
}

export function formatMoney(n: number | ""): string {
  if (n === "") return "";
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(n);
}
