// GET /api/wings/sftp?uuid=… — info koneksi SFTP satu server.
//
// Wings membuka SFTP di node (port `nodes.sftp_port`, default 2022) dan
// memvalidasi login ke panel lewat /api/remote/sftp/auth. Jadi yang perlu
// ditampilkan ke klien hanya host publik node, port, dan username
// `<username>.<uuid8>`. Password = password akun panel (tidak pernah disimpan).

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbFindWingsServer, dbGetNode, getNodePublicHost, serverAddress } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";
import { SFTP_PASSWORD_HINT, sftpSuffix, sftpUsername } from "@/lib/sftp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });

  const srv = dbFindWingsServer(uuid);
  if (!srv) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  if (!canAccess(me, srv)) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });

  const node = dbGetNode(srv.node_id ?? 1);
  const host = getNodePublicHost(srv.node_id) || node?.fqdn || "";
  const port = node?.sftp_port ?? 2022;
  // Username memakai nama akun yang sedang login: tiap orang punya kredensial
  // sendiri, dan server dibedakan oleh akhiran uuid.
  const username = sftpUsername(me.username, srv.uuid);

  return NextResponse.json(
    {
      host,
      port,
      username,
      suffix: sftpSuffix(srv.uuid),
      password_hint: SFTP_PASSWORD_HINT,
      enabled: node?.sftp_enabled !== 0,
      // Alamat internal Wings (bukan yang diketik klien) — buat admin cek.
      wings_bind: node ? `:${node.sftp_port}` : null,
      address: serverAddress(srv).host,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
