// Month and day boundaries in the office's time zone, so a deal closed on the
// evening of the 31st counts in that month, not the next.

export const TZ = "America/Toronto";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** Wall-clock parts in Toronto. month is 0 to 11. */
export function localParts(ms: number): { y: number; m: number; d: number } {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month) - 1, d: Number(p.day) };
}

function offsetMs(ms: number): number {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)) - Math.floor(ms / 1000) * 1000;
}

/** Epoch ms of Toronto midnight on y-m-d (month 0 to 11; overflow rolls over). */
export function localMidnight(y: number, m: number, d = 1): number {
  const guess = Date.UTC(y, m, d);
  const first = guess - offsetMs(guess);
  return guess - offsetMs(first);
}

/** "YYYY-MM-01" for the Toronto month that holds ms. */
export function localMonthKey(ms: number): string {
  const { y, m } = localParts(ms);
  return `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Today's Toronto calendar date as a UTC-midnight timestamp, to compare with HubSpot date-only fields. */
export function localDayAsUtc(ms: number): number {
  const { y, m, d } = localParts(ms);
  return Date.UTC(y, m, d);
}
