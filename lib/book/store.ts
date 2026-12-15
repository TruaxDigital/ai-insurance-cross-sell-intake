import "server-only";
import type postgres from "postgres";
import { getSql } from "../db";
import type { MonthTarget, TargetRow } from "./scorecard";

// Neon tables for My Book. Plan targets live only here, never in the repo.
//   book_targets: one row per producer per month, loaded by Roberta.
//   book_cache:   last built scorecard totals per producer (numbers only, no client data).

let ready: Promise<void> | null = null;

export function requireSql(): postgres.Sql {
  const db = getSql();
  if (!db) throw new Error("DATABASE_URL is not set on the server");
  return db;
}

export async function ensureBookTables(db = requireSql()) {
  ready ??= (async () => {
    await db`
      create table if not exists book_targets (
        owner_email text not null,
        month date not null,
        gwp numeric not null default 0,
        new_business numeric not null default 0,
        new_policies numeric not null default 0,
        leads numeric not null default 0,
        updated_by text,
        updated_at timestamptz not null default now(),
        primary key (owner_email, month)
      )`;
    await db`
      create table if not exists book_cache (
        owner_email text not null,
        kind text not null,
        data jsonb not null,
        refreshed_at timestamptz not null default now(),
        primary key (owner_email, kind)
      )`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
}

export async function getTargets(ownerEmail: string, year: number): Promise<MonthTarget[]> {
  const db = requireSql();
  await ensureBookTables(db);
  const rows = await db<{ month: Date; gwp: string; new_business: string; new_policies: string; leads: string }[]>`
    select month, gwp, new_business, new_policies, leads from book_targets
    where owner_email = ${ownerEmail.toLowerCase()}
      and month >= ${`${year}-01-01`} and month < ${`${year + 1}-01-01`}
    order by month`;
  return rows.map((r) => ({
    month: new Date(r.month).toISOString().slice(0, 10),
    gwp: Number(r.gwp),
    newBusiness: Number(r.new_business),
    newPolicies: Number(r.new_policies),
    leads: Number(r.leads),
  }));
}

/** Producers with any target row, for the nightly sync and the admin picker. */
export async function targetOwners(): Promise<string[]> {
  const db = requireSql();
  await ensureBookTables(db);
  const rows = await db<{ owner_email: string }[]>`select distinct owner_email from book_targets order by owner_email`;
  return rows.map((r) => r.owner_email);
}

export async function listAllTargets(year: number): Promise<TargetRow[]> {
  const db = requireSql();
  await ensureBookTables(db);
  const rows = await db<{ owner_email: string; month: Date; gwp: string; new_business: string; new_policies: string; leads: string }[]>`
    select owner_email, month, gwp, new_business, new_policies, leads from book_targets
    where month >= ${`${year}-01-01`} and month < ${`${year + 1}-01-01`}
    order by owner_email, month`;
  return rows.map((r) => ({
    ownerEmail: r.owner_email,
    month: new Date(r.month).toISOString().slice(0, 10),
    gwp: Number(r.gwp),
    newBusiness: Number(r.new_business),
    newPolicies: Number(r.new_policies),
    leads: Number(r.leads),
  }));
}

/** Upserts every row in one transaction. Rows not in the file stay as they are. */
export async function upsertTargets(rows: TargetRow[], by: string): Promise<number> {
  const db = requireSql();
  await ensureBookTables(db);
  await db.begin(async (tx) => {
    for (const r of rows) {
      await tx`
        insert into book_targets (owner_email, month, gwp, new_business, new_policies, leads, updated_by, updated_at)
        values (${r.ownerEmail}, ${r.month}, ${r.gwp}, ${r.newBusiness}, ${r.newPolicies}, ${r.leads}, ${by}, now())
        on conflict (owner_email, month) do update set
          gwp = excluded.gwp, new_business = excluded.new_business, new_policies = excluded.new_policies,
          leads = excluded.leads, updated_by = excluded.updated_by, updated_at = now()`;
    }
  });
  return rows.length;
}

export async function readCache<T>(ownerEmail: string, kind: string): Promise<{ data: T; refreshedAt: Date } | null> {
  const db = requireSql();
  await ensureBookTables(db);
  const [row] = await db<{ data: T; refreshed_at: Date }[]>`
    select data, refreshed_at from book_cache where owner_email = ${ownerEmail.toLowerCase()} and kind = ${kind}`;
  return row ? { data: row.data, refreshedAt: new Date(row.refreshed_at) } : null;
}

export async function writeCache(ownerEmail: string, kind: string, data: unknown) {
  const db = requireSql();
  await ensureBookTables(db);
  await db`
    insert into book_cache (owner_email, kind, data, refreshed_at)
    values (${ownerEmail.toLowerCase()}, ${kind}, ${db.json(data as postgres.JSONValue)}, now())
    on conflict (owner_email, kind) do update set data = excluded.data, refreshed_at = now()`;
}
