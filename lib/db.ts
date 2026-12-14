import "server-only";
import postgres from "postgres";
import type { Submission, SubmitResponse } from "./schema";

// Submission log in Postgres (Neon via the Vercel Marketplace, or any Postgres).
// Every attempt is logged: payload in, per-line result out, warnings and errors.
// This table also feeds Phase 2 reporting (X-dates and deals by producer).

let sql: postgres.Sql | null = null;
let ready: Promise<void> | null = null;

/** Shared Postgres client. Returns null when no database is configured. */
export function getSql(): postgres.Sql | null {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return null;
  sql ??= postgres(url, { max: 1, idle_timeout: 20, prepare: false });
  return sql;
}

async function ensureTable(db: postgres.Sql) {
  ready ??= db`
    create table if not exists submissions (
      id bigserial primary key,
      received_at timestamptz not null default now(),
      producer_email text,
      client_email text,
      line_count int,
      deals_created int,
      tasks_created int,
      duplicates int,
      errors int,
      xdates_captured int,
      ok boolean,
      payload jsonb not null,
      result jsonb
    )`.then(() => undefined);
  await ready;
}

export async function logSubmission(
  payload: unknown,
  parsed: Submission | null,
  result: SubmitResponse,
): Promise<string | null> {
  const db = getSql();
  if (!db) return null;
  await ensureTable(db);
  const lines = result.lines ?? [];
  const xdates = parsed ? parsed.lines.filter((l) => l.exactDate || l.renewalMonth).length : 0;
  const [row] = await db`
    insert into submissions
      (producer_email, client_email, line_count, deals_created, tasks_created, duplicates, errors, xdates_captured, ok, payload, result)
    values (
      ${parsed?.producerEmail ?? null},
      ${parsed?.clientEmail ?? null},
      ${parsed?.lines.length ?? 0},
      ${lines.filter((l) => l.kind === "deal" && l.status === "created").length},
      ${lines.filter((l) => l.kind === "task" && l.status === "created").length},
      ${lines.filter((l) => l.status === "duplicate").length},
      ${lines.filter((l) => l.status === "error").length},
      ${xdates},
      ${result.ok},
      ${db.json(payload as postgres.JSONValue)},
      ${db.json(result as unknown as postgres.JSONValue)}
    )
    returning id`;
  return String(row.id);
}
