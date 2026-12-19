// POST /api/wings/servers/migrate  { uuid, node_id, start? }  → { job }
// GET  /api/wings/servers/migrate?job=ID                      → status job
//
// Pindahkan server ke node Wings lain: volume disalin, port diambil dari kolam
// node tujuan, container lama dihapus. Dijalankan sebagai job latar — salinan
// volume besar lewat sshfs bisa >1 jam, jauh melewati umur satu request HTTP.
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbCreateJob, dbGetJob, dbUpdateJob } from "@/lib/db";
import { migrateServer } from "@/lib/migrate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { uuid?: string; node_id?: number; start?: boolean };
  if (!body.uuid || !body.node_id) return NextResponse.json({ error: "uuid dan node_id wajib" }, { status: 400 });

  const job = dbCreateJob("migrate", body.uuid, "mengantre…");
  // Tidak di-await: request balik langsung dengan id job, UI memantau progres.
  void migrateServer(body.uuid, Number(body.node_id), {
    start: Boolean(body.start),
    onProgress: (phase, pct) => {
      try {
        dbUpdateJob(job, { phase, pct });
      } catch {
        /* job bisa keburu dihapus; progres bukan hal kritis */
      }
    },
  })
    .then((r) => dbUpdateJob(job, { phase: "selesai", pct: 100, status: "done", detail: r }))
    .catch((e: unknown) => dbUpdateJob(job, { status: "failed", error: (e as Error).message.slice(0, 500) }));

  return NextResponse.json({ job }, { status: 202 });
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const id = Number(new URL(req.url).searchParams.get("job"));
  if (!id) return NextResponse.json({ error: "job wajib" }, { status: 400 });
  const row = dbGetJob(id);
  if (!row) return NextResponse.json({ error: "job tidak ada" }, { status: 404 });
  return NextResponse.json(row);
}
