// Jadwal berkala per server — yang dulu cuma bisa dilakukan manual.
//   GET    /api/wings/schedules?uuid=...   → daftar
//   POST   /api/wings/schedules  {uuid,action,every_min}
//   PATCH  /api/wings/schedules  {id,enabled}
//   DELETE /api/wings/schedules?id=...
//
// Eksekusinya ditangani worker di lib/scheduler.ts (dipanggil instrumentation),
// bukan oleh request ini — jadi menutup browser tidak menghentikan jadwal.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, dbCreateSchedule, dbDeleteSchedule, dbGetSchedule, dbListSchedules, dbSetScheduleEnabled, SCHEDULE_ACTIONS, type ScheduleAction } from "@/lib/db";
import { dbFindWingsServer } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const MIN_EVERY = 5;
const MAX_EVERY = 7 * 24 * 60;

function srv(uuid: string | null, me: Parameters<typeof canAccess>[0]) {
  if (!uuid) return null;
  const s = dbFindWingsServer(uuid);
  if (!s) return null;
  if (!canAccess(me, s)) return "denied" as const;
  return s;
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  const s = srv(uuid, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  return NextResponse.json({ rows: dbListSchedules(uuid!) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; action?: string; every_min?: number };
  const s = srv(body.uuid ?? null, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);

  const action = body.action as ScheduleAction;
  if (!SCHEDULE_ACTIONS.includes(action)) return err("aksi tidak dikenal");
  const every = Math.round(Number(body.every_min));
  if (!Number.isFinite(every) || every < MIN_EVERY || every > MAX_EVERY) {
    return err(`interval harus ${MIN_EVERY}–${MAX_EVERY} menit`);
  }
  // Backup tiap 5 menit = disk penuh dalam sehari. Paksa minimal sejam.
  if (action === "backup" && every < 60) return err("backup minimal tiap 60 menit");

  const id = dbCreateSchedule(body.uuid!, action, every);
  audit("wings.schedule.create", body.uuid!, "ok", { action, every });
  return NextResponse.json({ ok: true, id });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { id?: number; enabled?: boolean };
  const id = Number(body.id);
  if (!Number.isInteger(id)) return err("id wajib");

  // Jadwal tak punya kolom pemilik — pastikan server-nya masih milik pemanggil.
  const rows = dbGetSchedule(id);
  if (!rows) return err("jadwal tidak ada", 404);
  const s = srv(rows.server_id, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);

  if (!dbSetScheduleEnabled(id, Boolean(body.enabled))) return err("jadwal tidak ada", 404);
  audit("wings.schedule.toggle", rows.server_id, "ok", { id, enabled: Boolean(body.enabled) });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return err("id wajib");
  const rows = dbGetSchedule(id);
  if (!rows) return err("jadwal tidak ada", 404);
  const s = srv(rows.server_id, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  if (!dbDeleteSchedule(id)) return err("jadwal tidak ada", 404);
  audit("wings.schedule.delete", rows.server_id, "ok", { id });
  return NextResponse.json({ ok: true });
}
