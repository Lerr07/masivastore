// DELETE /api/servers/<id>[?purge=1&confirm=<slug>&keep=1]
//
// Tanpa purge: hanya hapus dari registry (agent di mesin tetap hidup).
// Dengan purge: minta agent menghapus server-nya sendiri, lalu tunggu 8 detik —
// agent mematikan dirinya setelah teardown, sama seperti manager.py lama.

import { NextResponse } from "next/server";
import { AgentError, callAgent } from "@/lib/agent";
import { audit, dbDeleteServer, dbFreePort, dbSetServerDomain } from "@/lib/db";
import { findServer } from "@/lib/registry";
import { authEnabled, requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH: setel/kosongkan domain khusus server (mis. play.domainmu.my.id). */
export async function PATCH(req: Request, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  const { id } = await ctx.params;
  const srv = await findServer(id);
  if (!srv) return NextResponse.json({ error: "server tidak terdaftar" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as { domain?: string };
  const domain = String(body.domain ?? "").trim().toLowerCase();
  if (domain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return NextResponse.json({ error: "domain tidak valid" }, { status: 400 });
  }
  dbSetServerDomain(id, domain);
  audit("server.domain", srv.name, "ok", { domain });
  return NextResponse.json({ ok: true, domain }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request, ctx: Ctx) {
  // Hapus/purge hanya pemilik panel — member tidak boleh menghapus server siapa pun.
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  const { id } = await ctx.params;
  const url = new URL(req.url);
  const purge = url.searchParams.get("purge") === "1";
  const confirm = url.searchParams.get("confirm") ?? "";
  const keepBackups = url.searchParams.get("keep") === "1";

  const srv = await findServer(id);
  if (!srv) return NextResponse.json({ error: "server tidak terdaftar" }, { status: 404 });

  let purged: unknown = null;

  if (purge) {
    try {
      const status = await callAgent<{ slug?: string }>(srv, "/status", { timeoutMs: 10_000 });
      const slug = status.slug ?? "";
      if (!slug) {
        audit("server.purge", srv.name, "failed", { reason: "agent tidak melaporkan slug" });
        return NextResponse.json(
          { error: "agent ini tidak melaporkan slug; hanya server hasil wizard yang bisa dihapus total" },
          { status: 400 },
        );
      }
      purged = await callAgent(srv, "/purge", {
        body: { slug, confirm, keep_backups: keepBackups },
        timeoutMs: 120_000,
      });
      // Agent mematikan dirinya sendiri setelah teardown.
      await new Promise((r) => setTimeout(r, 8000));
    } catch (e) {
      const message = e instanceof AgentError ? e.message : (e as Error).message;
      audit("server.purge", srv.name, "failed", { error: message });
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  // Bebaskan alokasi port node SEBELUM baris server hilang: tanpa ini port itu
  // tetap "terpakai" selamanya dan alokasi berikutnya melompat ke port yang
  // tidak dipakai siapa pun.
  if (srv.port) dbFreePort(srv.host, srv.port);

  dbDeleteServer(id);
  audit(purge ? "server.purge" : "server.remove", srv.name, "ok", { url: srv.url, keepBackups, port: srv.port });

  return NextResponse.json({ ok: true, purged }, { headers: { "Cache-Control": "no-store" } });
}
