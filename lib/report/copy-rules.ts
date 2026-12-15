import type { ReportContent } from "./types";

// Aaron's writing rules. Applied to every model-written string before it reaches a PDF.

export const BANNED_PHRASES = [
  "ensure", "crucial", "vital", "nestled", "uncover", "journey", "embark", "unleash", "dive", "world",
  "delve", "discover", "plethora", "whether", "indulge", "more than just", "not just", "unlock", "unveil",
  "look no further", "world of", "realm", "elevate", "whether you're", "landscape", "navigate", "daunting",
  "both style", "tapestry", "unique blend", "blend", "enhancing", "game changer", "stand out", "stark", "contrast",
] as const;

// Match whole words plus common inflections (ensures, navigating, discovered, dives).
function phraseRegex(p: string) {
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`\\b${esc}(?:s|es|d|ed|ing|r|rs)?\\b`, "i");
}
const BANNED_RE = BANNED_PHRASES.map((p) => [p, phraseRegex(p)] as const);

/** Mechanical fixes that never change meaning: dashes, ellipses, company name. */
export function normalizeText(s: string): string {
  return s
    .replace(/\s*[—―]\s*/g, ", ") // em dash -> comma
    .replace(/(\d)\s*–\s*(\d)/g, "$1 to $2") // en dash ranges -> "to"
    .replace(/\s*–\s*/g, ", ")
    .replace(/\s+--\s+/g, ", ")
    .replace(/…|\.\.\./g, ".")
    .replace(/\bAI Insurance Organi[sz]ation\b/g, "Ai Insurance Organization")
    .replace(/,\s*,/g, ",")
    .trim();
}

type Walker = (s: string, path: string) => string;
function walk(content: ReportContent, fn: Walker): ReportContent {
  const rec = (v: unknown, path: string): unknown => {
    if (typeof v === "string") return path.endsWith(".url") ? v : fn(v, path);
    if (Array.isArray(v)) return v.map((x, i) => rec(x, `${path}[${i}]`));
    if (v && typeof v === "object")
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rec(x, path ? `${path}.${k}` : k)]));
    return v;
  };
  return rec(content, "") as ReportContent;
}

export function normalizeContent(c: ReportContent): ReportContent {
  return walk(c, (s) => normalizeText(s));
}

/** Returns one warning per field that still breaks a rule. Empty array means clean. */
export function findCopyIssues(c: ReportContent): string[] {
  const issues: string[] = [];
  walk(c, (s, path) => {
    if (path.startsWith("sources")) return s; // third-party titles are quoted as published
    for (const [p, re] of BANNED_RE) if (re.test(s)) issues.push(`${path}: uses "${p}"`);
    if (/[—–]/.test(s)) issues.push(`${path}: dash`);
    if (/\bAt Ai Insurance Organization\b/.test(s)) issues.push(`${path}: starts with "At Ai Insurance Organization"`);
    if (/\bQuebec\b|\bQu[eé]bec\b/i.test(s)) issues.push(`${path}: mentions Quebec`);
    if (/\p{Extended_Pictographic}/u.test(s)) issues.push(`${path}: emoji`);
    return s;
  });
  return issues;
}
