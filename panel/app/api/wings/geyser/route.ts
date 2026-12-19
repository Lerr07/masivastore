// GET  /api/wings/geyser?uuid=…            → laporan keadaan Geyser (port, jar, config, kandidat alamat)
// GET  /api/wings/geyser?uuid=…&verify=1   → + probe signaling ke internet
// GET  /api/wings/geyser?job=ID            → status job penerapan
// POST /api/wings/geyser {uuid}            → terapkan (job latar, ~30-90 detik)
//
// Tombol ini untuk KLIEN: satu klik, tanpa mengedit YAML, tanpa memilih port.
// Semua yang diputuskan (loader, folder, port Bedrock, alamat publik) dibaca
// dari data server+node, bukan dari IP yang ditulis di kode.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbCreateJob, dbGetJob, dbUpdateJob, dbRunningJob } from "@/lib/db";
import { dbFindWingsServer } from "@/lib/wings-db";
import { canAccess, canWrite } from "@/lib/access";
import { applyGeyser, inspectGeyser } from "@/lib/geyser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Penerapan bisa >1 menit (unduh jar + restart + tunggu boot + probe).
export const maxDuration = 300;

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

async function mine(uuid: string | null) {
  if (!uuid) return { error: err("uuid wajib") } as const;
  const srv = dbFindWingsServer(uuid);
  if (!srv) return { error: err("server tidak ada", 404) } as const;
  return { srv } as const;
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);

  // Polling progres: job tidak membawa uuid, jadi diperiksa lebih dulu.
  const jobId = Number(url.searchParams.get("job"));
  if (jobId) {
    const row = dbGetJob(jobId);
    if (!row) return err("job tidak ada", 404);
    return NextResponse.json(row);
  }

  const got = await mine(url.searchParams.get("uuid"));
  if ("error" in got) return got.error;
  if (!canAccess(me, got.srv)) return err("bukan server Anda", 403);

  try {
    const state = await inspectGeyser(got.srv.uuid, { verify: url.searchParams.get("verify") === "1" });
    const running = dbRunningJob("geyser");
    return NextResponse.json({
      ...state,
      can_write: canWrite(me, got.srv),
      job: running && running.target === got.srv.uuid ? running.id : null,
    });
  } catch (e) {
    return err((e as Error).message, 409);
  }
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string };
  const got = await mine(body.uuid ?? null);
  if ("error" in got) return got.error;
  const srv = got.srv;
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);

  // Satu penerapan sekaligus per server: dua restart bersamaan = kacau.
  const running = dbRunningJob("geyser");
  if (running && running.target === srv.uuid) return NextResponse.json({ job: running.id, already: true }, { status: 202 });

  const job = dbCreateJob("geyser", srv.uuid, "menyiapkan…");
  void applyGeyser(srv.uuid, (phase, pct) => {
    try {
      dbUpdateJob(job, { phase, pct });
    } catch {
      /* job bisa keburu dibersihkan; progres bukan hal kritis */
    }
  })
    .then((r) => dbUpdateJob(job, { phase: "selesai", pct: 100, status: "done", detail: r }))
    .catch((e: unknown) => dbUpdateJob(job, { status: "failed", error: (e as Error).message.slice(0, 600) }));

  return NextResponse.json({ job }, { status: 202 });
}
