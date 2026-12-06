// Signed session cookie for the dashboard. Works in both the proxy (edge) and API routes.
// The cookie holds "<expiry>.<hmac>", never the password itself.
export const COOKIE = "dash_session";
export const SESSION_DAYS = 14;

function secret(): string {
  const s = process.env.DASHBOARD_SECRET || process.env.DASHBOARD_PASSWORD || "";
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function makeSession(): Promise<string> {
  const exp = String(Date.now() + SESSION_DAYS * 86400_000);
  return `${exp}.${await hmac("session:" + exp)}`;
}

export async function checkSession(token: string | undefined): Promise<boolean> {
  if (!token || !secret()) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac("session:" + exp));
}

export async function checkPassword(given: string): Promise<boolean> {
  const real = process.env.DASHBOARD_PASSWORD || "";
  if (real.length < 12 || typeof given !== "string") return false;
  // Compare HMACs so timing does not leak the password length or content.
  return safeEqual(await hmac("pw:" + given), await hmac("pw:" + real));
}
