"use client";

// Kolom kanan: angka live. Sumbernya dua: status 5 detik (uptime, disk, jaringan)
// dan metrics 1 detik (CPU, RAM, TPS, pemain). Alamat dan disk hanya di sini —
// mengulanginya di panel Info adalah bug (DESIGN.md).

import { useServers } from "@/components/providers/ServersProvider";
import { Panel } from "@/components/ui/Panel";
import { DASH, addrOf, fmtNum, meterCls, playersOf, rate, tpsOf, upSince } from "@/lib/format";
import type { Metrics, ServerRow } from "@/lib/types";

export function StatusPanel({
  row,
  metrics,
  live,
}: {
  row: ServerRow;
  metrics: Metrics | undefined;
  live: boolean;
}) {
  const { role } = useServers();
  const st = row.status;
  const cpu = metrics?.cpu ?? st?.cpu ?? null;
  const memUsed = metrics?.mem_used ?? st?.mem_used ?? null;
  const memLimit = metrics?.mem_limit ?? st?.mem_limit ?? null;
  const memPct = metrics?.mem_pct ?? st?.mem_pct ?? 0;
  const tps = (metrics?.tps?.length ? metrics.tps[0] : null) ?? tpsOf(st);
  const tpsSamples = metrics?.tps ?? st?.tps ?? [];
  const players = metrics?.players ?? playersOf(row);

  const diskUsed = st?.disk_used ?? null;
  const diskTotal = st?.disk_total ?? null;
  const diskPct = diskTotal ? Math.round((100 * (diskUsed ?? 0)) / diskTotal) : 0;
  return (
    <Panel title="Status" sub={live ? "live · 5 dtk" : "offline"}>
      <div className="pad">
        <dl className="res">
          <div className="res-row">
            <dt>Alamat</dt>
            <dd>
              <b style={{ fontFamily: "var(--mono)", fontSize: 12.5, fontWeight: 600 }}>{addrOf(row)}</b>
            </dd>
          </div>

          <div className="res-row">
            <dt>Uptime</dt>
            <dd>
              <b>{live ? upSince(st?.since) || DASH : "berhenti"}</b>
              <span className="sub">{live && st?.since ? `sejak ${String(st.since).replace(" UTC", "")}` : ""}</span>
            </dd>
          </div>

          <div className="res-row">
            <dt>Beban CPU</dt>
            <dd>
              <b>{cpu === null ? DASH : `${fmtNum(cpu)}%`}</b>
              {cpu !== null ? (
                <span className={`meter ${meterCls(cpu)}`}>
                  <i style={{ width: `${Math.min(100, cpu)}%` }} />
                </span>
              ) : null}
              <span className="sub">{role === "owner" && st?.load ? `load ${String(st.load)}` : ""}</span>
            </dd>
          </div>

          <div className="res-row">
            <dt>Memori</dt>
            <dd>
              <b>
                {memUsed === null ? (
                  DASH
                ) : (
                  <>
                    {fmtNum(memUsed)} <i style={{ fontStyle: "normal", fontSize: 12.5, color: "var(--mut)" }}>/ {fmtNum(memLimit)} MB</i>
                  </>
                )}
              </b>
              <span className={`meter ${meterCls(memPct)}`}>
                <i style={{ width: `${Math.min(100, memPct)}%` }} />
              </span>
              <span className="sub">{memUsed === null ? "" : `${memPct}% terpakai`}</span>
            </dd>
          </div>

          <div className="res-row">
            <dt>Disk</dt>
            <dd>
              <b>
                {diskUsed === null ? (
                  DASH
                ) : (
                  <>
                    {fmtNum(diskUsed)}{" "}
                    <i style={{ fontStyle: "normal", fontSize: 12.5, color: "var(--mut)" }}>/ {fmtNum(diskTotal)} GB</i>
                  </>
                )}
              </b>
              <span className={`meter ${meterCls(diskPct)}`}>
                <i style={{ width: `${Math.min(100, diskPct)}%` }} />
              </span>
              <span className="sub">{diskTotal ? `${diskPct}% terpakai dari ${fmtNum(diskTotal)} GB` : ""}</span>
            </dd>
          </div>

          <div className="res-row">
            <dt>Jaringan</dt>
            <dd>
              <b>↓ {rate(st?.net_in)}</b>
              <span className="sub">
                ↑ {st?.net_out === null || st?.net_out === undefined ? "" : rate(st.net_out)}
              </span>
            </dd>
          </div>

          <div className="res-row">
            <dt>TPS</dt>
            <dd>
              <b className={tps !== null && tps < 15 ? "down" : "up"}>{tps === null ? DASH : tps.toFixed(1)}</b>
              <span className="sub">
                {tpsSamples.length
                  ? `min ${Math.min(...tpsSamples).toFixed(1)} dari ${tpsSamples.length} sampel`
                  : "belum ada sampel"}
              </span>
            </dd>
          </div>

          <div className="res-row">
            <dt>Pemain</dt>
            <dd>
              <b>
                {players.length}{" "}
                <i style={{ fontStyle: "normal", fontSize: 12.5, color: "var(--mut)" }}>/ {fmtNum(st?.max_players)}</i>
              </b>
              <span className="sub">{players.length ? players.join(", ") : "tidak ada pemain online"}</span>
            </dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}
