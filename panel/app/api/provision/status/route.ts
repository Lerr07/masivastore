// GET /api/provision/status — progres job provisioning terakhir.
// Dibaca dari SQLite, jadi tetap benar walau halaman ditutup atau tab di-refresh.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { dbLatestJob, dbReapStaleJobs } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  dbReapStaleJobs();
  const job = dbLatestJob("provision");

  if (!job) {
    return NextResponse.json({ progress: null }, { headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json(
    {
      progress: {
        id: job.id,
        pct: job.pct,
        phase: job.phase ?? "",
        status: job.status,
        failed: job.status === "failed",
        error: job.error,
        ts: job.started_at,
        ended_at: job.ended_at,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
