"use client";

// Log panel: aksi terakhir dari /api/audit (hanya pemilik). Daftar biasa, bukan
// tabel data — pegangan untuk menjawab "siapa melakukan apa barusan".

import { useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { ago } from "@/lib/format";

type Entry = { id: number; ts: string; action: string; target: string | null; result: string };

const ACTIONS: Record<string, string> = {
  "server.add": "server ditambahkan",
  "server.remove": "server dilepas",
  "server.purge": "server dihapus total",
  "server.register-manual": "server didaftarkan manual",
  "server.provision": "provisioning server",
  "server.grant": "akses server diberikan",
  "server.owner": "pemilik server diganti",
  "host.ensure": "agent dipastikan siap",
  "host.ports": "port node diubah",
  "host.remove": "node dilepas",
  "order.create": "pesanan dibuat",
  "order.approve": "pesanan disetujui",
  "order.active": "pesanan diaktifkan",
  "topup.create": "saldo masuk diajukan",
  "topup.approve": "saldo masuk disetujui",
  "auth.login": "masuk",
  "auth.register": "akun baru",
  "auth.password": "password diganti",
  "auth.sessions": "sesi diakhiri",
  "auth.supabase": "masuk via Google",
  "registry.cleanup": "registry dibersihkan",
};

function resultCls(result: string): string {
  if (result === "ok") return "rw ok";
  if (result === "failed") return "rw bad";
  return "rw run";
}

function resultTxt(result: string): string {
 if (result === "ok") return "berhasil";
 if (result === "failed") return "gagal";
 return result;
}

/** Baris identik bersebelahan (satu aksi menyentuh banyak server) jadi satu baris
 *  dengan hitungan — delapan "port node diubah" menenggelamkan aksi yang lain. */
function collapse(items: Entry[]): (Entry & { n: number })[] {
 const out: (Entry & { n: number })[] = [];
 for (const e of items) {
  const last = out[out.length - 1];
  if (last && last.action === e.action && last.target === e.target && last.result === e.result) {
   last.n += 1;
  } else {
   out.push({ ...e, n: 1 });
  }
 }
 return out;
}

export function LedgerPanel() {
  const [items, setItems] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/audit?limit=24", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: { items?: Entry[] }) => {
        if (alive) {
          setItems(d?.items ?? []);
          setFailed(false);
        }
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [nonce]);

  return (
    <Panel title="Log panel" sub="aksi terakhir">
      {failed && items === null ? (
        <div className="pad">
          <span className="mut">Log panel gagal dimuat.</span>{" "}
          <button type="button" onClick={() => setNonce((n) => n + 1)}>
            Coba lagi
          </button>
        </div>
      ) : items === null ? (
        <ul className="ledge">
          <li>
            <span className="lt">…</span>
            <span className="la">memuat…</span>
          </li>
        </ul>
      ) : items.length === 0 ? (
        <ul className="ledge">
          <li>
            <span className="la">belum ada aksi tercatat</span>
          </li>
        </ul>
      ) : (
        <ul className="ledge">
          {collapse(items).slice(0, 8).map((e) => (
            <li key={e.id}>
              <span className="lt" title={e.ts}>
                {ago(e.ts)}
              </span>
              <span className="la">
                {ACTIONS[e.action] ?? e.action.replace(/[._]+/g, " ")}
                {e.target ? (
                  <>
                    {" · "}
                    <b>{e.target}</b>
                  </>
                ) : null}
                {e.n > 1 ? <span className="mut"> ×{e.n}</span> : null}
              </span>
              <span className={resultCls(e.result)}>{resultTxt(e.result)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
