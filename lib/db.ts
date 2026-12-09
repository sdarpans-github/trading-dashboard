// Runs the desk's SQL against the Supabase Postgres database (server-side only).
// Everything runs in a READ ONLY transaction, except a short list of exact write
// statements the desk uses for ticking tasks, saving research choices and skipping tickets.
import postgres from "postgres";

let client: ReturnType<typeof postgres> | null = null;
function db() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // Match the Supabase connector's JSON: numbers as numbers, dates as plain "YYYY-MM-DD" text.
    client = postgres(url, {
      max: 3, idle_timeout: 20, prepare: false,
      types: {
        num: { to: 1700, from: [20, 1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
        day: { to: 1082, from: [1082], serialize: (x: unknown) => String(x), parse: (x: string) => x },
      }, ssl: /sslmode=disable/.test(url) ? false : "require" });
  }
  return client;
}

const ALLOWED_WRITES: RegExp[] = [
  /^update public\.user_tasks set done = not done, done_at = case when done then null else now\(\) end where id = \d+ returning \*$/,
  /^insert into public\.app_settings \(key, value, note, updated_at\) values \('research_decisions', jsonb_build_object\('[a-z_]+', jsonb_build_object\('d', '[a-z]+', 'at', now\(\)\)\), '[^';]*', now\(\)\) on conflict \(key\) do update set value = public\.app_settings\.value \|\| excluded\.value, updated_at = now\(\) returning value$/,
  /^update public\.app_settings set value = value - '[a-z_]+', updated_at = now\(\) where key = 'research_decisions' returning value$/,
  /^update public\.order_tickets set status='skipped', decided_at=now\(\), decided_via='desk' where id=\d+ and status='proposed' returning id$/,
];

export function isAllowedWrite(q: string) {
  const s = q.trim().replace(/\s+/g, " ");
  return ALLOWED_WRITES.some(r => r.test(s));
}

export async function runSql(q: string): Promise<unknown[]> {
  const s = q.trim();
  if (isAllowedWrite(s)) return db().begin(async tx => tx.unsafe(s)) as Promise<unknown[]>;
  return db().begin("read only", async tx => {
    await tx.unsafe("set local statement_timeout = '15s'");
    return tx.unsafe(s);
  }) as Promise<unknown[]>;
}
