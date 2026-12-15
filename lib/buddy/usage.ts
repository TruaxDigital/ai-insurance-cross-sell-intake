import "server-only";
import { requireSql } from "../book/store";
import { localParts } from "../book/time";

// Daily message caps per producer. Stores counts and token totals only.
// Chat text is never stored (AGENTS.md: no client data outside submissions).

export function dailyLimit(): number {
  return Number(process.env.BUDDY_DAILY_LIMIT) || 40;
}
export function deepDailyLimit(): number {
  return Number(process.env.BUDDY_DEEP_DAILY_LIMIT) || 5;
}

let ready: Promise<void> | null = null;
async function ensure() {
  const db = requireSql();
  ready ??= db`
    create table if not exists buddy_usage (
      user_email text not null,
      day date not null,
      messages int not null default 0,
      deep_messages int not null default 0,
      input_tokens bigint not null default 0,
      output_tokens bigint not null default 0,
      primary key (user_email, day)
    )`.then(() => undefined).catch((e) => {
      ready = null;
      throw e;
    });
  await ready;
  return db;
}

function today(now: Date) {
  const { y, m, d } = localParts(now.getTime());
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface Allowance {
  ok: boolean;
  used: number;
  limit: number;
  deepUsed: number;
  deepLimit: number;
}

/**
 * Reserves one message before the model is called, so parallel requests can't
 * slip past the cap. Returns ok false, and reserves nothing, once the cap is hit.
 */
export async function reserve(email: string, deep: boolean, now = new Date()): Promise<Allowance> {
  const db = await ensure();
  const d = today(now);
  const limit = dailyLimit();
  const deepLimit = deepDailyLimit();
  const rows = await db<{ messages: number; deep_messages: number }[]>`
    insert into buddy_usage (user_email, day, messages, deep_messages)
    values (${email}, ${d}, 1, ${deep ? 1 : 0})
    on conflict (user_email, day) do update set
      messages = buddy_usage.messages + 1,
      deep_messages = buddy_usage.deep_messages + ${deep ? 1 : 0}
    where buddy_usage.messages < ${limit}
      and (${!deep} or buddy_usage.deep_messages < ${deepLimit})
    returning messages, deep_messages`;
  if (rows.length) return { ok: true, used: rows[0].messages, limit, deepUsed: rows[0].deep_messages, deepLimit };
  const [cur] = await db<{ messages: number; deep_messages: number }[]>`
    select messages, deep_messages from buddy_usage where user_email = ${email} and day = ${d}`;
  return { ok: false, used: cur?.messages ?? limit, limit, deepUsed: cur?.deep_messages ?? 0, deepLimit };
}

export async function addTokens(email: string, input: number, output: number, now = new Date()) {
  const db = await ensure();
  await db`
    update buddy_usage set input_tokens = input_tokens + ${input}, output_tokens = output_tokens + ${output}
    where user_email = ${email} and day = ${today(now)}`;
}

export async function getAllowance(email: string, now = new Date()): Promise<Allowance> {
  const db = await ensure();
  const [cur] = await db<{ messages: number; deep_messages: number }[]>`
    select messages, deep_messages from buddy_usage where user_email = ${email} and day = ${today(now)}`;
  return { ok: (cur?.messages ?? 0) < dailyLimit(), used: cur?.messages ?? 0, limit: dailyLimit(), deepUsed: cur?.deep_messages ?? 0, deepLimit: deepDailyLimit() };
}
