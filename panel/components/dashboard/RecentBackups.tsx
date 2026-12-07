"use client";

// Panel "Backup terakhir": ambil 3 arsip terbaru lintas server (maks 4 agent),
// satu agent mati tidak boleh mengosongkan panel — sama seperti versi lama.

import { useEffect, useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { Panel } from "@/components/ui/Panel";
import { ago } from "@/lib/format";
import type { BackupItem } from "@/lib/types";

type Item = BackupItem & { srv: string };

const REFRESH_MS = 60_000;
const MAX_SERVERS = 4;

export function RecentBackups() {
  const { rows } = useServers();
  const [items, setItems] = useState<Item[] | null>(null);
  const idKey = rows.map((r) => r.id).join("|");

  useEffect(() => {
    const targets = idKey ? idKey.split("|").slice(0, MAX_SERVERS) : [];
    const names = new Map(rows.map((r) => [r.id, r.name]));
    let alive = true;

    const load = async () => {
      if (!targets.length) {
        if (alive) setItems([]);
        return;
      }
      const all: Item[] = [];
      await Promise.all(
        targets.map(async (id) => {
          try {
            const res = await fetch(`/api/server/${encodeURIComponent(id)}/backups`, { cache: "no-store" });
            if (!res.ok) return;
            const json = (await res.json()) as { items?: BackupItem[] };
            for (const b of (json.items ?? []).slice(0, 3)) all.push({ ...b, srv: names.get(id) ?? id });
          } catch {
            /* satu agent tidak terjangkau: lewati, jangan gagalkan panel */
          }
        }),
      );
      if (!alive) return;
      all.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
      setItems(all.slice(0, 3));
    };

    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey]);

  return (
    <Panel title="Backup terakhir" sub={items === null ? "memuat…" : items.length ? `${items.length} arsip terbaru` : "belum ada arsip"}>
      {items === null ? (
        <ul className="tasks">
          <li>
            <span className="box" />
            <span className="nm">
              <div className="skel" style={{ width: "60%" }} />
            </span>
          </li>
        </ul>
      ) : items.length === 0 ? (
        <ul className="tasks">
          <li>
            <span className="box" />
            <span className="nm">belum ada arsip</span>
          </li>
        </ul>
      ) : (
        <ul className="tasks">
          {items.map((b) => (
            <li key={`${b.srv}-${b.name}`}>
              <span className="box ok" aria-hidden="true">
                ✓
              </span>
              <span className="nm">
                {b.name}
                <br />
                <span className="tm">
                  {b.srv} · {b.mb} MB
                </span>
              </span>
              <span className="tm">{ago(b.mtime)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
