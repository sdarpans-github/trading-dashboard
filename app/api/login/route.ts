import { NextRequest, NextResponse } from "next/server";
import { COOKIE, SESSION_DAYS, checkPassword, makeSession } from "../../../lib/auth";

// Simple per-instance throttle against password guessing.
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) {
    return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
  }

  if (!process.env.DASHBOARD_PASSWORD || process.env.DASHBOARD_PASSWORD.length < 12) {
    return NextResponse.json({ error: "Dashboard password is not set up (needs 12+ characters)." }, { status: 503 });
  }

  const { password } = await req.json().catch(() => ({ password: "" }));
  if (await checkPassword(password)) {
    attempts.delete(ip);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE, await makeSession(), {
      httpOnly: true, secure: true, sameSite: "strict", maxAge: SESSION_DAYS * 86400, path: "/",
    });
    return res;
  }

  const n = (a?.n ?? 0) + 1;
  attempts.set(ip, { n, until: n >= 5 ? Date.now() + 15 * 60_000 : 0 });
  return NextResponse.json({ error: "Wrong password" }, { status: 401 });
}
