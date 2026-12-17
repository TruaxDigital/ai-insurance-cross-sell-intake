import "server-only";
import { requireSql } from "../book/store";

// One-time use for Scout change tokens. Stores only the token's random ID
// and its expiry, never client data. A token can be confirmed once.

let ready: Promise<void> | null = null;
async function ensure() {
  const db = requireSql();
  ready ??= db`
    create table if not exists buddy_confirms (
      jti text primary key,
      expires_at timestamptz not null
    )`.then(() => undefined).catch((e) => {
      ready = null;
      throw e;
    });
  await ready;
  return db;
}

/** Marks the token as spent. Returns false if it was already spent. */
export async function claimToken(jti: string, exp: number): Promise<boolean> {
  const db = await ensure();
  // Tidy rows whose tokens have expired anyway. Cheap with the table this small.
  await db`delete from buddy_confirms where expires_at < now() - interval '1 day'`;
  const rows = await db`
    insert into buddy_confirms (jti, expires_at) values (${jti}, ${new Date(exp)})
    on conflict (jti) do nothing
    returning jti`;
  return rows.length === 1;
}

/** Frees a token when nothing was written, so the producer can try again. */
export async function releaseToken(jti: string): Promise<void> {
  const db = await ensure();
  await db`delete from buddy_confirms where jti = ${jti}`;
}
