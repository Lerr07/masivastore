"use client";

// Halaman Servers: tabel yang sama dengan Dashboard, ditambah aksi Hapus.
// Dua tingkat: lepas dari daftar (agent tetap hidup) vs hapus total dari mesin.
// Keduanya dikonfirmasi terpisah dan tercatat di tabel audit.

import { useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { ServerTable } from "@/components/dashboard/ServerTable";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { isOn } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

export default function ServersPage() {
  const { rows, error, loading, refresh, role } = useServers();
  const { show } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const remove = async (row: ServerRow) => {
    if (busy) return;

    const leave = window.confirm(
      `Hapus ${row.name} dari daftar?\n\nAgent di mesin tetap hidup; server Minecraft-nya tidak disentuh.`,
    );
    if (!leave) return;

    const slug = typeof row.status?.slug === "string" ? row.status.slug : "";
    const purge =
      !!slug &&
      window.confirm(
        `Hapus TOTAL server "${row.name}" dari mesin juga?\n\nWorld, folder server, dan unit systemd akan dihapus. Tidak bisa dibatalkan.\n\n` +
          `OK = hapus total · Batal = hanya lepas dari daftar.`,
      );

    setBusy(row.id);
    try {
      const query = purge
        ? `?purge=1&confirm=${encodeURIComponent(slug)}&keep=0`
        : "";
      const res = await fetch(`/api/servers/${encodeURIComponent(row.id)}${query}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({ error: "respons bukan JSON" }))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      show(purge ? `${row.name} dihapus total dari mesin` : `${row.name} dilepas dari daftar`);
      refresh();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const alive = rows.filter((r) => isOn(r.status)).length;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Servers</h1>
          <p>{loading ? "memuat status server…" : `${rows.length} server · ${alive} hidup`}</p>
        </div>
        {role === "owner" ? (
          <div className="act">
            <Link className="btn p" href="/new">
              Buat server
            </Link>
            <Link className="btn" href="/add">
              Tambah agent
            </Link>
          </div>
        ) : null}
      </div>

      {error ? <ErrorBanner message={`Status server gagal dimuat: ${error}`} onRetry={refresh} /> : null}

      <Panel title={role === "owner" ? "Semua server" : "Server saya"} sub={busy ? "menghapus…" : undefined}>
        <ServerTable rows={rows} withDelete={role === "owner"} onDelete={(row) => void remove(row)} />
      </Panel>

      {role === "owner" ? (
        <p className="hint">
          Hapus dari daftar hanya melepas agent dari panel. Hapus total meminta agent menghapus world, folder server,
          dan unit systemd-nya sendiri — hanya tersedia untuk server yang melaporkan slug.
        </p>
      ) : null}
    </>
  );
}
