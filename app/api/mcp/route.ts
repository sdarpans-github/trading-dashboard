import { NextRequest, NextResponse } from "next/server";
import { runSql } from "../../../lib/db";
import { kiteConfigured, kiteTool } from "../../../lib/kite";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// The desk calls tools on two connectors: "Supabase" (execute_sql) and "Kite orders".
// This route answers those calls for the web version. Sign-in is enforced by proxy.ts.
const KITE_READ = new Set([
  "login", "get_margins", "get_positions", "get_orders", "get_holdings", "auto_stop_status",
  "get_quotes", "get_historical_data", "get_ltp", "get_ohlc", "get_trades",
]);

export async function POST(req: NextRequest) {
  const { server, tool, input } = await req.json().catch(() => ({}));
  try {
    if (server === "Supabase" && tool === "execute_sql") {
      const q = String(input?.query ?? "");
      if (!q || q.length > 20000) return NextResponse.json({ error: "Bad query" }, { status: 400 });
      const rows = await runSql(q);
      return NextResponse.json({ text: JSON.stringify(rows) });
    }
    if (server === "Kite orders") {
      if (tool === "place_order") {
        return NextResponse.json({ error: "Orders are approved and placed from the Claude desk, not this web copy." }, { status: 403 });
      }
      if (!KITE_READ.has(tool)) return NextResponse.json({ error: `Tool ${tool} is not available here` }, { status: 403 });
      if (!kiteConfigured()) return NextResponse.json({ error: "Kite server is not set up on this site (KITE_MCP_URL, KITE_MCP_KEY)" }, { status: 503 });
      const text = await kiteTool(tool, input && typeof input === "object" ? input : {});
      return NextResponse.json({ text });
    }
    return NextResponse.json({ error: "Unknown connector" }, { status: 400 });
  } catch (e: any) {
    // The desk reads "login" in a Kite error as "not logged in", so pass the message through.
    return NextResponse.json({ error: String(e?.message || e).slice(0, 300) }, { status: 502 });
  }
}
