import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Trade journal now lives in Supabase (project "trading-journal").
// Read-only: the dashboard uses the publishable key; Claude writes through its database connection.
const SB_URL = process.env.SUPABASE_URL!;
const SB_KEY = process.env.SUPABASE_ANON_KEY!;

async function sb<T = any>(path: string): Promise<T[]> {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    cache: "no-store",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  if (!res.ok) throw new Error(`Supabase ${path.split("?")[0]}: ${res.status}`);
  return res.json();
}

const STATUS: Record<string, string> = {
  approved: "✅ APPROVED",
  entry_placed: "✅ APPROVED",
  open: "🔵 EXECUTED",
  closed: "⚫ CLOSED",
  cancelled: "❌ REJECTED",
};

const EXIT_LABEL: Record<string, string> = {
  stop: "Stop loss hit",
  breakeven: "Stopped at breakeven",
  "3pm": "3PM exit",
  manual: "Manual exit",
  other: "Other exit",
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function computeDailyPnL(trades: any[]) {
  const byDay: Record<string, { date: string; pnl: number; wins: number; losses: number; flat: number }> = {};
  for (const t of trades) {
    if (!t.date || t.status !== "⚫ CLOSED") continue;
    if (!byDay[t.date]) byDay[t.date] = { date: t.date, pnl: 0, wins: 0, losses: 0, flat: 0 };
    const pnl = t.finalPnL ?? 0;
    byDay[t.date].pnl = round2(byDay[t.date].pnl + pnl);
    if (pnl > 0) byDay[t.date].wins++;
    else if (pnl < 0) byDay[t.date].losses++;
    else byDay[t.date].flat++;
  }
  return Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
}

function rulesFromJson(rules: Record<string, any>) {
  return Object.entries(rules).map(([k, v], i) => ({
    id: `R${i + 1}`,
    text: `${k.replace(/_/g, " ")}: ${typeof v === "string" ? v : JSON.stringify(v)}`,
    status: "Active",
  }));
}

export async function GET() {
  try {
    const [rows, versions, reviews, briefs] = await Promise.all([
      sb("trade_results?select=*&order=created_at.desc"),
      sb("rulebook_versions?select=*&approved_by_user=eq.true&order=effective_from.desc&limit=1"),
      sb("weekly_reviews?select=*&order=week_start.desc&limit=1"),
      sb("daily_briefs?select=*&order=trade_date.desc&limit=1"),
    ]);

    const allTrades = rows.map((r: any) => {
      const exit = r.exit_reason ? EXIT_LABEL[r.exit_reason] ?? r.exit_reason : "";
      const rText = r.r_multiple != null ? ` · ${r.r_multiple}R` : "";
      return {
        id:          String(r.id),
        createdTime: r.created_at,
        tradeName:   `${r.symbol} ORB ${r.direction === "short" ? "Short" : "Long"}`,
        stock:       r.symbol,
        status:      STATUS[r.status] ?? r.status,
        entryPrice:  r.entry_trigger,
        actualEntry: r.entry_fill,
        actualExit:  r.exit_fill,
        stopLoss:    r.stop_initial,
        target:      null,
        finalPnL:    r.net_pnl != null ? round2(Number(r.net_pnl)) : null,
        quantity:    r.qty,
        date:        r.trade_date,
        mode:        r.mode === "paper" ? "📄 PAPER" : "💰 LIVE",
        strategy:    `ORB ${r.rulebook_version ?? ""}`.trim(),
        regime:      r.india_vix != null ? `VIX ${r.india_vix}` : null,
        exitType:    exit || null,
        rMultiple:   r.r_multiple,
        relVolume:   r.rel_volume,
        orWidthPct:  r.or_width_pct,
        charges:     r.charges,
        notes:       [exit + rText, r.claude_note, r.user_note].filter(Boolean).join(" — "),
        reason:      [r.rel_volume != null ? `Rel. volume ${r.rel_volume}x` : "", r.or_width_pct != null ? `range ${r.or_width_pct}%` : "", r.sector ?? ""].filter(Boolean).join(", "),
      };
    });

    const closedTrades = allTrades.filter((t) => t.status === "⚫ CLOSED");
    const pnl = (t: any) => t.finalPnL ?? 0;
    const totalPnL = closedTrades.reduce((s, t) => s + pnl(t), 0);
    const winners = closedTrades.filter((t) => pnl(t) > 0);
    const losers = closedTrades.filter((t) => pnl(t) < 0);
    const flat = closedTrades.filter((t) => pnl(t) === 0);
    const best = closedTrades.reduce((b: any, t) => (pnl(t) > (b?.finalPnL ?? -Infinity) ? t : b), null);
    const worst = closedTrades.reduce((w: any, t) => (pnl(t) < (w?.finalPnL ?? Infinity) ? t : w), null);
    const avg = (xs: any[]) => (xs.length ? xs.reduce((s, t) => s + pnl(t), 0) / xs.length : 0);
    const days = new Set(closedTrades.map((t) => t.date)).size;
    const rs = closedTrades.map((t) => t.rMultiple).filter((x) => x != null).map(Number);

    const overview = {
      totalTrades: closedTrades.length,
      totalPnL: round2(totalPnL),
      winRate: closedTrades.length ? Math.round((winners.length / closedTrades.length) * 100) : 0,
      winners: winners.length, losers: losers.length, flat: flat.length,
      avgWin: round2(avg(winners)), avgLoss: round2(avg(losers)),
      avgR: rs.length ? round2(rs.reduce((a, b) => a + b, 0) / rs.length) : null,
      bestTrade: best ? { name: best.tradeName, pnl: best.finalPnL } : null,
      worstTrade: worst ? { name: worst.tradeName, pnl: worst.finalPnL } : null,
      activeTrades: allTrades.filter((t) => t.status === "🔵 EXECUTED").length,
      pendingTrades: allTrades.filter((t) => t.status === "✅ APPROVED").length,
      tradingDays: days,
      dailyPnL: computeDailyPnL(allTrades),
    };

    const v = versions[0];
    const framework = {
      rules: v ? rulesFromJson(v.rules) : [],
      learnings: [] as any[],
      hypotheses: [] as any[],
      dayCount: days,
      rulebookVersion: v?.version ?? null,
    };

    const rv = reviews[0];
    const latestReview = rv
      ? { title: `Weekly review — week of ${rv.week_start}`, date: rv.week_start, summary: rv.summary ?? "" }
      : { title: "", date: "", summary: "" };

    const b = briefs[0];
    const brief = b
      ? { date: b.trade_date, headline: b.headline ?? "", text: b.brief ?? "", watchlist: b.watchlist ?? [], kiteLoginDone: !!b.kite_login_done, updatedAt: b.updated_at }
      : null;

    return NextResponse.json({ trades: allTrades, overview, framework, latestReview, brief });
  } catch (err: any) {
    return NextResponse.json({ error: "Failed", message: err.message }, { status: 500 });
  }
}
