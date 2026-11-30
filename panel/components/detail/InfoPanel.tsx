"use client";

// Fakta statis server. Alamat dan disk sengaja tidak ada di sini — sudah di Status.

import { useServers } from "@/components/providers/ServersProvider";
import { Panel } from "@/components/ui/Panel";
import { DASH, fmtNum } from "@/lib/format";
import type { ServerRow } from "@/lib/types";
import { PLUGIN_LOADERS } from "./DetailTabs";

export function InfoPanel({ row, live }: { row: ServerRow; live: boolean }) {
  const { role } = useServers();
  const st = row.status;
  const mods = Array.isArray(st?.mods) ? (st.mods as string[]) : [];

  const rows: Array<[string, string, boolean?]> = [
    ["Versi", `${st?.loader ?? "?"} ${st?.mc_version ?? ""}`.trim()],
    ["Port", String(st?.port ?? DASH)],
    ["Maks pemain", fmtNum(st?.max_players as number | undefined)],
    ["World", st?.world_mb ? `${st.world_mb} MB` : DASH],
    [PLUGIN_LOADERS.has(String(st?.loader ?? "").toLowerCase()) ? "Plugin terpasang" : "Mod terpasang",
     String(mods.length)],
    ["RCON", st?.rcon ? "aktif" : "tidak aktif"],
    ["Mode online", st?.online_mode === false ? "nonaktif (cracked)" : "aktif"],
    ["Slug", String(st?.slug ?? DASH), true],
    ["Agent", String(row.url ?? "").replace("127.0.0.1", row.host || "127.0.0.1"), true],
    ["MOTD", String(st?.motd ?? DASH).replace(/\u00a7[0-9a-fk-or]/gi, "")],
  ];

  const visible = rows.filter(([key]) => {
    if (key === "Slug" && (!st?.slug || role !== "owner")) return false;
    if (key === "Agent" && role !== "owner") return false;
    return true;
  });

  return (
    <Panel title="Info server" sub={<span className={`chip ${live ? "ok" : "bad"}`}>{live ? "hidup" : "berhenti"}</span>}>
      <div className="pad">
        <dl className="kv">
          {visible.map(([key, value, mono]) => (
            <div key={key} style={{ display: "contents" }}>
              <dt>{key}</dt>
              <dd className={mono ? "mono" : undefined} title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
}
