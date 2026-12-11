// Setting server: server.properties (vanilla/Paper) atau server.properties Bedrock.
// GET  /api/wings/props?uuid=...     → { exists, values, props }
// POST /api/wings/props {uuid, values} → tulis balik (baris lain dipertahankan)

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "@/lib/wings-db";
import { canAccess, canWrite } from "@/lib/access";
import { ensureVolumeRoot, safeJoin, volumeDir, volumeRootFor, withWritable } from "@/lib/volume";
import { PROPS, coerce, mergeProps, parseProps } from "@/lib/properties";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

/** Akar volume node tempat server ini berjalan (lokal atau mount sshfs). */
async function rootOf(nodeId: number | null): Promise<string> {
  const localId = dbLocalNode()?.id ?? 1;
  const nid = nodeId ?? localId;
  const root = volumeRootFor(nid, localId);
  await ensureVolumeRoot(root, nid, nid === localId ? null : (dbGetNode(nid)?.ssh_port ?? null));
  return root;
}

/** server.properties di akar volume. Bedrock memakai nama & isi yang sama. */
function propsPath(uuid: string, root: string): string {
  return safeJoin(volumeDir(uuid, root), "server.properties");
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  const root = await rootOf(srv.node_id).catch(() => null);
  const text = root ? await fs.readFile(propsPath(uuid, root), "utf8").catch(() => null) : null;
  const values = text === null ? {} : parseProps(text).values;
  return NextResponse.json({ exists: text !== null, values, props: PROPS });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; values?: Record<string, string> };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);
  if (!body.values || typeof body.values !== "object") return err("values wajib");

  const known = new Map(PROPS.map((p) => [p.key, p]));
  const next: Record<string, string> = {};
  for (const [key, raw] of Object.entries(body.values)) {
    const spec = known.get(key);
    if (!spec) return err(`kunci tidak didukung: ${key}`);
    const val = coerce(spec, String(raw ?? ""));
    if (val === null) return err(`nilai tidak sah untuk ${key}`);
    next[key] = val;
  }
  if (!Object.keys(next).length) return err("tidak ada yang diubah");

  const root = await rootOf(srv.node_id);
  const p = propsPath(body.uuid, root);
  const text = await fs.readFile(p, "utf8").catch(() => "");
  const merged = mergeProps(parseProps(text), next);
  // Nilai masuk ke file yang dibaca server, bukan shell — tapi newline tetap
  // ditolak supaya satu field tidak bisa menyisipkan kunci lain.
  if (Object.values(next).some((v) => v.includes("\n"))) return err("nilai tidak boleh berisi baris baru");
  await withWritable(
    body.uuid,
    async () => {
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, merged, "utf8");
    },
    root,
  );
  audit("wings.props.write", body.uuid, "ok", next);
  return NextResponse.json({ ok: true });
}
