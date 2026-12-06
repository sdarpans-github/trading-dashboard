// Stands in for the Claude artifact runtime: the desk asks for the "mcp" capability and calls
// tools on two connectors. Here every call goes to this site's own /api/mcp route instead.
(function () {
  async function callTool(server, tool, input) {
    const res = await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ server, tool, input: input || {} }),
    });
    if (res.status === 401) { location.href = "/login"; throw new Error("Not signed in"); }
    const j = await res.json().catch(() => ({ error: "Bad reply from server" }));
    if (!res.ok) throw new Error(j.error || "Request failed");
    return { payload: { content: [{ type: "text", text: j.text }] } };
  }
  window.claude = { use: async (name) => (name === "mcp" ? { callTool } : null) };
})();
