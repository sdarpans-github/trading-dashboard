// Minimal MCP client for the self-hosted Kite server (streamable HTTP, JSON-RPC).
// Server-side only: KITE_MCP_URL and KITE_MCP_KEY never reach the browser.
const URL_ = process.env.KITE_MCP_URL || "";
const KEY = process.env.KITE_MCP_KEY || "";

let session: string | null = null;
let nextId = 1;

async function rpc(method: string, params: unknown, notify = false): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "X-Api-Key": KEY,
  };
  if (session) headers["Mcp-Session-Id"] = session;
  const body = notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: nextId++, method, params };
  const res = await fetch(URL_, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
  const sid = res.headers.get("mcp-session-id");
  if (sid) session = sid;
  if (notify) return null;
  if (res.status === 404 || res.status === 400) { session = null; throw new Error(`session:${res.status}`); }
  if (!res.ok) throw new Error(`Kite server ${res.status}`);
  const text = await res.text();
  let msg: any = null;
  if ((res.headers.get("content-type") || "").includes("text/event-stream")) {
    for (const line of text.split("\n")) if (line.startsWith("data:")) {
      const m = JSON.parse(line.slice(5));
      if (m.id !== undefined) msg = m;
    }
  } else msg = JSON.parse(text);
  if (!msg) throw new Error("Empty reply from Kite server");
  if (msg.error) throw new Error(msg.error.message || "Kite server error");
  return msg.result;
}

async function ensureSession() {
  if (session) return;
  await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "trading-dashboard", version: "1.0" },
  });
  await rpc("notifications/initialized", {}, true);
}

export function kiteConfigured() { return Boolean(URL_ && KEY); }

// Returns the tool's text output; throws with the server's message when the tool reports an error.
export async function kiteTool(name: string, args: Record<string, unknown>): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await ensureSession();
      const r = await rpc("tools/call", { name, arguments: args });
      const text = (r?.content || []).map((c: any) => c.text || "").join("");
      if (r?.isError) throw new Error(text || "Kite tool failed");
      return text;
    } catch (e: any) {
      if (attempt === 0 && String(e?.message).startsWith("session:")) continue;
      throw e;
    }
  }
  throw new Error("Kite server unreachable");
}
