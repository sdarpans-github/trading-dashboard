import { NextResponse } from "next/server";

// Trade approvals now happen in the Claude chat, and the journal is written by Claude.
// The dashboard is read-only.
export async function POST() {
  return NextResponse.json(
    { error: "Approvals now happen in the Claude chat; the dashboard is read-only." },
    { status: 410 }
  );
}
