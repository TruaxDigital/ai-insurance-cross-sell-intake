import "server-only";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import type { ReportContent, StoredReport } from "./types";
import type { Source } from "./research";

// Bump when the prompt or schema changes so old cached reports are not reused.
export const REPORT_VERSION = 1;
export const CACHE_DAYS = 30;

export function cacheKey(sector: string, specialty: string, province: string) {
  const spec = specialty.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `v${REPORT_VERSION}|${sector.toLowerCase()}|${spec}|${province}`;
}

// In-memory fallback so local dev works without a database. Not durable on Vercel.
const mem = new Map<string, StoredReport>();
const memDrafts = new Map<string, ResearchDraft>();

/** Research notes saved between the two generate steps (each step is its own request). */
export type ResearchDraft = {
  id: string; cacheKey: string; sector: string; specialty: string; province: string;
  notes: string; sources: Source[]; createdBy: string;
};
let ready: Promise<void> | null = null;

function db() {
  const sql = getSql();
  if (!sql) return null;
  ready ??= (async () => {
    await sql`create table if not exists industry_reports (
      id uuid primary key,
      cache_key text not null,
      sector text not null,
      specialty text not null default '',
      province text not null,
      content jsonb not null,
      model text not null,
      copy_warnings jsonb not null default '[]'::jsonb,
      created_by text,
      created_at timestamptz not null default now()
    )`;
    await sql`create index if not exists industry_reports_cache_idx on industry_reports (cache_key, created_at desc)`;
    await sql`create table if not exists industry_report_shares (
      id bigserial primary key,
      report_id uuid not null references industry_reports(id),
      producer_email text not null,
      contact_id text,
      deal_id text,
      note_id text,
      file_id text,
      status text not null,
      error text,
      created_at timestamptz not null default now()
    )`;
    await sql`create table if not exists industry_report_drafts (
      id uuid primary key,
      cache_key text not null,
      sector text not null,
      specialty text not null default '',
      province text not null,
      notes text not null,
      sources jsonb not null,
      created_by text not null,
      created_at timestamptz not null default now()
    )`;
  })();
  return { sql, ready };
}

type Row = {
  id: string; cache_key: string; sector: string; specialty: string; province: string;
  content: ReportContent; model: string; copy_warnings: string[]; created_at: Date;
};
const toReport = (r: Row): StoredReport => ({
  id: r.id, cacheKey: r.cache_key, sector: r.sector, specialty: r.specialty, province: r.province,
  content: r.content, model: r.model, copyWarnings: r.copy_warnings, createdAt: new Date(r.created_at).toISOString(),
});

export async function findCached(key: string): Promise<StoredReport | null> {
  const d = db();
  if (!d) {
    const hit = [...mem.values()].filter((r) => r.cacheKey === key).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return hit && Date.now() - Date.parse(hit.createdAt) < CACHE_DAYS * 864e5 ? hit : null;
  }
  await d.ready;
  const rows = await d.sql<Row[]>`select * from industry_reports
    where cache_key = ${key} and created_at > now() - make_interval(days => ${CACHE_DAYS})
    order by created_at desc limit 1`;
  return rows[0] ? toReport(rows[0]) : null;
}

export async function getReport(id: string): Promise<StoredReport | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const d = db();
  if (!d) return mem.get(id) ?? null;
  await d.ready;
  const rows = await d.sql<Row[]>`select * from industry_reports where id = ${id} limit 1`;
  return rows[0] ? toReport(rows[0]) : null;
}

export async function saveReport(
  r: Omit<StoredReport, "id" | "createdAt">,
  createdBy: string,
): Promise<StoredReport> {
  const id = randomUUID();
  const d = db();
  if (!d) {
    const rec = { ...r, id, createdAt: new Date().toISOString() };
    mem.set(id, rec);
    return rec;
  }
  await d.ready;
  const rows = await d.sql<Row[]>`insert into industry_reports
    (id, cache_key, sector, specialty, province, content, model, copy_warnings, created_by)
    values (${id}, ${r.cacheKey}, ${r.sector}, ${r.specialty}, ${r.province},
      ${d.sql.json(r.content as never)}, ${r.model}, ${d.sql.json(r.copyWarnings)}, ${createdBy})
    returning *`;
  return toReport(rows[0]);
}

export async function logShare(s: {
  reportId: string; producerEmail: string; contactId?: string | null; dealId?: string | null;
  noteId?: string | null; fileId?: string | null; status: "attached" | "failed"; error?: string | null;
}) {
  const d = db();
  if (!d) return;
  await d.ready;
  await d.sql`insert into industry_report_shares
    (report_id, producer_email, contact_id, deal_id, note_id, file_id, status, error)
    values (${s.reportId}, ${s.producerEmail}, ${s.contactId ?? null}, ${s.dealId ?? null},
      ${s.noteId ?? null}, ${s.fileId ?? null}, ${s.status}, ${s.error ?? null})`;
}

/** Deal IDs (from the given list) that already have a report attached. */
export async function dealsWithReports(dealIds: string[]): Promise<Set<string>> {
  const d = db();
  if (!d || !dealIds.length) return new Set();
  await d.ready;
  const rows = await d.sql<{ deal_id: string }[]>`
    select distinct deal_id from industry_report_shares
    where status = 'attached' and deal_id = any(${dealIds})`;
  return new Set(rows.map((r) => r.deal_id));
}

export async function saveDraft(r: Omit<ResearchDraft, "id">): Promise<string> {
  const id = randomUUID();
  const d = db();
  if (!d) { memDrafts.set(id, { ...r, id }); return id; }
  await d.ready;
  await d.sql`delete from industry_report_drafts where created_at < now() - interval '1 day'`;
  await d.sql`insert into industry_report_drafts (id, cache_key, sector, specialty, province, notes, sources, created_by)
    values (${id}, ${r.cacheKey}, ${r.sector}, ${r.specialty}, ${r.province}, ${r.notes}, ${d.sql.json(r.sources as never)}, ${r.createdBy})`;
  return id;
}

/** A draft is only readable by the producer who started it. */
export async function getDraft(id: string, createdBy: string): Promise<ResearchDraft | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const d = db();
  if (!d) { const m = memDrafts.get(id); return m && m.createdBy === createdBy ? m : null; }
  await d.ready;
  const rows = await d.sql<{ id: string; cache_key: string; sector: string; specialty: string; province: string; notes: string; sources: Source[]; created_by: string }[]>`
    select * from industry_report_drafts where id = ${id} and created_by = ${createdBy} limit 1`;
  const r = rows[0];
  return r ? { id: r.id, cacheKey: r.cache_key, sector: r.sector, specialty: r.specialty, province: r.province, notes: r.notes, sources: r.sources, createdBy: r.created_by } : null;
}

export async function deleteDraft(id: string) {
  const d = db();
  if (!d) { memDrafts.delete(id); return; }
  await d.ready;
  await d.sql`delete from industry_report_drafts where id = ${id}`;
}
