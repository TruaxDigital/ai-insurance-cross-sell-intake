// Settings for My Book (scorecard, Today list) and Buddy chat. Each can be
// changed with an env var, no code change.

function list(v: string | undefined): string[] {
  return (v || "").split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** Staff who load targets and can view any producer's book (Roberta, Don, Aaron). */
export function bookAdmins(): string[] {
  return list(process.env.BOOK_ADMIN_EMAILS);
}

export function isBookAdmin(email: string): boolean {
  return bookAdmins().includes(email.toLowerCase());
}

/** Deals with no logged activity in this many days show as stale. */
export function staleDays(): number {
  return Number(process.env.STALE_DEAL_DAYS) || 30;
}

/** New leads still untouched after this many hours show on the Today list. */
export function leadWindowHours(): number {
  return Number(process.env.LEAD_RESPONSE_HOURS) || 24;
}

/** Cached book data older than this is rebuilt on page load. */
export const CACHE_MAX_AGE_MS = 26 * 60 * 60 * 1000;
