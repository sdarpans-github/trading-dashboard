# trading-dashboard

Web copy of the Claude **Trading desk** artifact, for opening outside Claude (any browser, add to home screen).

- `/` opens the desk (`public/desk.html`), the same page as the artifact.
- `/classic` keeps the older React dashboard.
- Every page needs the dashboard password (`DASHBOARD_PASSWORD`, 12+ characters).

## How it works

The artifact talks to two Claude connectors. Here, `public/desk-shim.js` sends the same calls to `/api/mcp` instead:

| Desk call | Web route does |
| --- | --- |
| Supabase `execute_sql` | Runs on `DATABASE_URL` inside a **read-only** transaction. Only four exact writes are allowed: tick a task, save or undo a Learning choice, skip a ticket. |
| Kite read tools (margins, holdings, positions, orders, quotes, history, login link) | Calls the Kite server with `KITE_MCP_URL` + `KITE_MCP_KEY`, server-side only. |
| Kite `place_order` | Refused. Orders are approved and placed from the Claude desk. |

## Environment variables (Vercel > Settings > Environment Variables)

| Name | Value |
| --- | --- |
| `DASHBOARD_PASSWORD` | Already set |
| `DATABASE_URL` | Supabase > Connect > Transaction pooler connection string, with the database password filled in |
| `KITE_MCP_URL` | The Kite orders connector URL (claude.ai > Settings > Connectors) |
| `KITE_MCP_KEY` | The connector's `x-api-key` value |

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are still used by `/classic`.

## Updating the desk

After the artifact changes, copy its `index.html` and run:

```
npm run sync-desk -- path/to/index.html
```
