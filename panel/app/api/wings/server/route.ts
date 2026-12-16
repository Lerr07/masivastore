// GET   /api/wings/server?uuid=... — detail satu server (baris panel + egg).
// PATCH /api/wings/server {uuid, name?, image?, memory_mb?, disk_mb?, cpu_percent?, startup?, env?, allocation_port?}
//       owner saja. Setelah simpan, config di-sync ke Wings (wingsSyncServer)
//       supaya start berikutnya memakai nilai baru.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbUpdateWingsServer, dbUsedPublicPorts, serverAddress } from "@/lib/wings-db";
import { canAccess, canWrite, isOwner } from "@/lib/access";
import { wingsPower, wingsReinstallServer, wingsServerState, wingsSyncServer } from "@/lib/wings-client";
import { loaderOf, softwareOf } from "@/lib/mcKind";
import { listVersions } from "@/lib/mcVersions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

/**
 * Kunci env yang menyimpan versi MC untuk server ini.
 *
 * Sumber kebenaran = variabel EGG, bukan `srv.env`. `srv.env` hanya berisi apa
 * yang pernah ditulis panel, jadi sisa kunci lama (mis. MINECRAFT_VERSION pada
 * server Fabric yang egg-nya memakai MC_VERSION) membuat versi baru ditulis ke
 * kunci yang tidak dibaca install script egg: panel bilang "tersimpan", jar
 * tidak pernah berganti. Urutan di bawah = urutan prioritas bila egg punya
 * lebih dari satu kunci versi.
 */
const VERSION_KEYS = ["MC_VERSION", "MINECRAFT_VERSION", "BEDROCK_VERSION", "VANILLA_VERSION", "DL_VERSION", "SERVER_VERSION", "VERSION"];

type VersionCarrier = {
  egg: { json: { variables?: Array<{ env_variable: string; default_value?: string | null }> } };
  env?: Record<string, string>;
};

function versionKeyOf(srv: VersionCarrier): string {
  const declared = new Set((srv.egg.json.variables ?? []).map((v) => v.env_variable));
  for (const k of VERSION_KEYS) if (declared.has(k)) return k;
  for (const k of VERSION_KEYS) if (k in (srv.env ?? {})) return k;
  return "MINECRAFT_VERSION";
}

/** Versi efektif: nilai env, kalau kosong pakai default egg (mis. "latest"). */
function effectiveVersion(srv: VersionCarrier): string {
  const key = versionKeyOf(srv);
  const set = (srv.env ?? {})[key];
  if (set) return set;
  const def = (srv.egg.json.variables ?? []).find((v) => v.env_variable === key)?.default_value;
  return def ?? "";
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  // ?op=versions — daftar versi MC yang bisa dipasang untuk software egg ini.
  if (url.searchParams.get("op") === "versions") {
    const software = softwareOf(`${srv.egg.name} ${srv.image}`);
    try {
      return NextResponse.json({ software, versions: await listVersions(software) });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }

  const hay = `${srv.egg.name} ${srv.name} ${srv.image}`;
  const hit = loaderOf(hay);
  const vKey = versionKeyOf(srv);
  // Alamat yang diketik pemain: subdomain server bila ada, kalau tidak host
  // publik node (domain yang diisi di tab Node), dengan port publik/NAT.
  const addr = serverAddress(srv);
  // can_manage = boleh ubah alokasi/startup/versi/hapus (admin saja).
  return NextResponse.json({
    ...srv,
    address: `${addr.host}:${addr.port}`,
    kind: hit?.kind ?? null,
    kind_dir: hit?.dir ?? null,
    software: softwareOf(hay),
    version_key: vKey,
    mc_version: effectiveVersion(srv),
    node_id: srv.node_id,
    node: dbGetNode(srv.node_id ?? 1)?.name ?? "—",
    hostname: serverAddress(srv).hostname,
    can_manage: isOwner(me),
    can_write: canWrite(me, srv),
  });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as {
    uuid?: string;
    name?: string;
    description?: string | null;
    image?: string;
    memory_mb?: number;
    domain?: string | null;
    disk_mb?: number;
    cpu_percent?: number;
    startup?: string;
    env?: Record<string, string>;
    allocation_port?: number;
    public_port?: number | null;
    // Ganti versi MC: tulis env versi lalu jalankan reinstall egg.
    mc_version?: string;
    reinstall?: boolean;
  };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  // Klien boleh mengganti nama & deskripsi, versi MC (tab Versi), versi Java
  // (image, dibatasi ke daftar egg), serta startup command + env egg.
  // Kunci lain — RAM, disk, CPU, port, subdomain — tetap admin saja: itu
  // tanggung jawab alokasi node.
  const mkeys = ["uuid", "name", "description", "mc_version", "reinstall", "startup", "env", "image"];
  const onlyMeta = Object.keys(body).every((k) => mkeys.includes(k));
  if (!isOwner(me) && !(onlyMeta && canWrite(me, srv))) {
    return err("hanya admin — klien hanya bisa mengubah nama, deskripsi, startup command, dan variabel egg", 403);
  }

  const patch: Parameters<typeof dbUpdateWingsServer>[1] = {};
  const renaming = typeof body.name === "string" && body.name.trim() && body.name.trim() !== srv.name;
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
  if (body.description !== undefined) patch.description = body.description;
  if (typeof body.image === "string" && body.image.trim()) {
    const img = body.image.trim();
    // Versi Java = image docker. Klien hanya boleh memilih yang terdaftar di
    // egg — image sembarang berarti menjalankan apa pun sebagai root.
    if (!isOwner(me) && !Object.values(srv.egg.json?.docker_images ?? {}).includes(img)) {
      return err("versi Java harus salah satu pilihan egg", 403);
    }
    patch.image = img;
  }
  if (typeof body.memory_mb === "number") patch.memory_mb = clamp(body.memory_mb, 64, 16384);
  if (typeof body.disk_mb === "number") patch.disk_mb = Math.max(0, Math.floor(body.disk_mb));
  if (typeof body.cpu_percent === "number") patch.cpu_percent = Math.max(0, Math.floor(body.cpu_percent));
  if (typeof body.startup === "string") patch.startup = body.startup.trim() || null;
  // Merge, bukan timpa: klien mengirim env tanpa kunci versi (kunci itu milik
  // tab Versi), jadi menimpa akan menghapus versi MC yang sudah tersimpan.
  if (body.env && typeof body.env === "object") patch.env = { ...(srv.env ?? {}), ...(body.env as Record<string, string>) };
  if (body.domain !== undefined) {
    const d = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
    if (d && !/^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/.test(d)) return err("domain tidak valid");
    patch.domain = d || null;
  }
  if (typeof body.allocation_port === "number") {
    const p = Math.floor(body.allocation_port);
    if (p < 1 || p > 65535) return err("port harus 1–65535");
    patch.allocation_port = p;
  }
  if (body.public_port !== undefined) {
    // null/0 = tidak ada NAT, pemain memakai allocation_port.
    const raw = body.public_port;
    if (raw === null || raw === 0) {
      patch.public_port = null;
    } else {
      const p = Math.floor(Number(raw));
      if (!Number.isFinite(p) || p < 1 || p > 65535) return err("port publik harus 1–65535");
      const used = dbUsedPublicPorts(body.uuid, srv.node_id);
      if (used.includes(p)) return err(`port publik ${p} sudah dipakai server lain`);
      patch.public_port = p;
    }
  }
  if (typeof body.mc_version === "string" && body.mc_version.trim()) {
    const raw = body.mc_version.trim();
    // Versi MC selalu angka bertitik (1.21.4, 1.21.100.20); tolak isian aneh
    // karena nilai ini masuk ke command line container.
    if (!/^\d+(\.\d+){1,3}$/.test(raw)) return err("versi MC tidak valid");
    // Tulis ke kunci egg, lalu buang kunci versi lain yang tidak dipakai egg:
    // sisa kunci lama dibaca lebih dulu oleh modsTarget()/geyser dan membuat
    // pilihan mod mengikuti versi yang salah.
    const merged: Record<string, string> = { ...(patch.env ?? srv.env ?? {}) };
    const key = versionKeyOf(srv);
    for (const k of VERSION_KEYS) if (k !== key) delete merged[k];
    merged[key] = raw;
    patch.env = merged;
  }

  dbUpdateWingsServer(body.uuid, patch);
  // Beritahu Wings config berubah (start berikutnya memakai nilai baru).
  try {
    await wingsSyncServer(srv.node_id, body.uuid);
  } catch {
    /* Wings mungkin offline; baris panel tetap sumber kebenaran */
  }

  // Ganti versi = install ulang jar. Dunia & plugin tidak disentuh script egg.
  //
  // Wings membalas 202 SEBELUM script jalan, dan menolak reinstall selagi server
  // hidup ("cannot obtain installation lock"). Jadi 202 bukan bukti jar berganti.
  // Di sini: matikan server, minta reinstall, lalu tunggu bukti dari Wings —
  // POST /remote/servers/{uuid}/install memperbarui installed_at.
  let reinstalling = false;
  let warning: string | undefined;
  if (body.reinstall) {
    try {
      const st = await wingsServerState(srv.node_id, body.uuid).catch(() => null);
      if (st?.is_running) await wingsPower(srv.node_id, body.uuid, "stop", 30);
      const before = dbFindWingsServer(body.uuid)?.installed_at ?? null;
      await wingsReinstallServer(srv.node_id, body.uuid);
      reinstalling = true;
      const outcome = await waitForInstall(body.uuid, before);
      if (outcome === "failed") {
        reinstalling = false;
        warning = "Wings melaporkan install gagal — cek konsol install di tab Activity.";
      } else if (outcome === "timeout") {
        warning = "Install masih berjalan di Wings. Tunggu sampai selesai, lalu Start; kalau versi belum berubah, ulangi Pasang.";
      }
    } catch (e) {
      audit("wings.server.reinstall", body.uuid, "gagal", { error: (e as Error).message });
      return NextResponse.json({ ok: true, reinstalling: false, warning: `config tersimpan, reinstall gagal: ${(e as Error).message}` });
    }
  }
  audit(renaming ? "wings.server.rename" : "wings.server.update", body.uuid, "ok", { ...patch, reinstalling, warning });
  return NextResponse.json({ ok: true, reinstalling, ...(warning ? { warning } : {}) });
}

/**
 * Tunggu Wings melaporkan hasil install. Sinyal yang bisa dipercaya hanya
 * `installed_at`, yang ditulis POST /remote/servers/{uuid}/install saat script
 * selesai. Status install_failed/reinstall_failed = Wings menyatakan gagal.
 *
 * Batas 150 detik: Fabric butuh ~2 menit (apt update + unduh jar). Bila lewat,
 * laporkan "masih berjalan" — lebih baik daripada bilang "dipasang" padahal belum.
 */
async function waitForInstall(uuid: string, installedAtBefore: string | null): Promise<"ok" | "failed" | "timeout"> {
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    const cur = dbFindWingsServer(uuid);
    if (!cur) return "failed";
    if (cur.status === "reinstall_failed" || cur.status === "install_failed") return "failed";
    if (cur.installed_at && cur.installed_at !== installedAtBefore) return "ok";
    await new Promise((r) => setTimeout(r, 2500));
  }
  return "timeout";
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.floor(n)));
}
