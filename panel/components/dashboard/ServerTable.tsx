"use client";

// Tabel server: satu-satunya tempat angka live tampil berulang.
//
// Kolom memakai lebar eksplisit (colgroup + table-layout: fixed) supaya angka yang
// berubah tiap detik tidak menggeser kolom. Di bawah 860px tabel berubah jadi kartu
// berlabel (data-l) — port dari panel lama, karena tabel selebar 847px tidak bisa
// dipakai di layar 360px tanpa scroll horizontal.

import { useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import { EmptyState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";
import { jpost } from "@/lib/api";
import { DASH, addrOf, fmtNum, isOn, meterCls, playersLabel, playersOf, tpsOf } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

const COLS = 8;

/** Pesan agent yang tidak terjangkau: bahasa operator, bukan pesan mentah JS. */
function agentErrorLabel(error: string | undefined): string {
  if (!error) return "";
  if (/fetch failed|TimeoutError|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|socket hang up|aborted/i.test(error)) {
    return "agent tidak menjawab";
  }
  return error.length > 48 ? `${error.slice(0, 48)}…` : error;
}

/** Lebar kolom tetap. Nama mengambil sisa ruang; angka tetap sempit dan stabil. */
function ColGroup() {
  return (
    <colgroup>
      <col />
      <col style={{ width: 136 }} />
      <col style={{ width: 156 }} />
      {/* 84px: "PEMAIN" butuh 81px pada tracking 0.07em — 78px memotongnya jadi "PEMA…". */}
      <col style={{ width: 84 }} />
      <col style={{ width: 60 }} />
      <col style={{ width: 60 }} />
      <col style={{ width: 190 }} />
      <col style={{ width: 172 }} />
    </colgroup>
  );
}

export function ServerTable({
  rows,
  withDelete = false,
  onDelete,
}: {
  rows: ServerRow[];
  withDelete?: boolean;
  onDelete?: (row: ServerRow) => void;
}) {
  const { metrics, loading, role, refresh } = useServers();
  const { show } = useToast();
  const [starting, setStarting] = useState<string | null>(null);

  const startOne = async (row: ServerRow) => {
    if (starting) return;
    setStarting(row.id);
    try {
      await jpost(`/api/server/${encodeURIComponent(row.id)}/action`, { action: "start" });
      show(`${row.name} dinyalakan`);
      setTimeout(refresh, 900);
    } catch (e) {
      show(`gagal menyalakan ${row.name}: ${(e as Error).message}`, "err");
    } finally {
      setStarting(null);
    }
  };

  if (loading && rows.length === 0) {
    return (
      <div className="tw">
        <table className="ct">
          <ColGroup />
          <thead>
            <tr>
              <th>Nama</th>
              <th>Status</th>
              <th>Alamat</th>
              <th className="num">Pemain</th>
              <th className="num">TPS</th>
              <th className="num">CPU</th>
              <th>RAM (MB)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <SkeletonRows rows={3} cols={COLS} />
          </tbody>
        </table>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title="Belum ada server"
        message={
          role === "owner"
            ? "Daftarkan agent lebih dulu, atau buat server baru lewat wizard. Tanpa agent, panel ini tidak punya apa pun untuk dipantau."
            : "Akunmu belum memiliki server aktif."
        }
        action={
          role === "owner" ? (
            <Link className="btn" href="/add" style={{ marginTop: 8 }}>
              Tambah agent
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="tw">
      <table className="ct">
        <ColGroup />
        <thead>
          <tr>
            <th>Nama</th>
            <th>Status</th>
            <th>Alamat</th>
            <th className="num">Pemain</th>
            <th className="num">TPS</th>
            <th className="num">CPU</th>
            <th className="num">RAM (MB)</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const m = metrics[row.id];
            const players = m?.players ?? playersOf(row);
            const tps = (m?.tps && m.tps.length ? m.tps[0] : null) ?? tpsOf(row.status);
            const cpu = m?.cpu ?? row.status?.cpu;
            const used = m?.mem_used ?? row.status?.mem_used;
            const limit = m?.mem_limit ?? row.status?.mem_limit;
            const pct = m?.mem_pct ?? row.status?.mem_pct ?? 0;
            const max = row.status?.max_players;

            // Server baru dari pesanan: provisioning masih jalan, angka live belum ada.
            if (row.installing) {
              const pct = Math.max(0, Math.min(100, row.installing.pct));
              const failed = /gagal/i.test(row.installing.phase);
              return (
                <tr key={row.id}>
                  <td data-l="">
                    <b className="srv-name">{row.name}</b>
                    <div className="mut">{row.installing.phase}</div>
                  </td>
                  <td data-l="Status">
                    <span className={failed ? "st bad" : "st lag"}>
                      <i aria-hidden="true" />
                      {failed ? "gagal dipasang" : "sedang dipasang"}
                    </span>
                  </td>
                  <td className="mono" data-l="Alamat" colSpan={5}>
                    <span className="ram">
                      <span className="meter">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                      <span>{pct}%</span>
                    </span>
                  </td>
                  <td className="acts" data-l="" style={{ textAlign: "right" }}>
                    <Link className="btn" href={`/servers/${encodeURIComponent(row.id)}`}>
                      Detail
                    </Link>
                  </td>
                </tr>
              );
            }

            return (
              <tr key={row.id}>
                <td data-l="">
                  <b className="srv-name">{row.name}</b>
                  {/* Baris metadata hanya ditulis kalau agent benar-benar melapor. Server
                      tak terjangkau dulu mencetak "?" (placeholder loader) + "·" sebelum
                      pesan galatnya — tiga tanda baca untuk satu keadaan. */}
                  <div className="mut" title={row.error}>
                    {row.status
                      ? [row.status.loader, row.status.mc_version, row.error ? agentErrorLabel(row.error) : ""]
                          .filter(Boolean)
                          .join(" · ")
                      : agentErrorLabel(row.error)}
                  </div>
                </td>
                <td data-l="Status">
                  <StatusPill status={row.status} error={row.error} />
                </td>
                <td className="mono" data-l="Alamat">
                  <span title={addrOf(row)}>{addrOf(row)}</span>
                </td>
                <td className="num" data-l="Pemain">
                  {isOn(row.status) ? playersLabel(players, max) : <span className="mut">—</span>}
                </td>
                {isOn(row.status) ? (
                  <>
                    <td className="num" data-l="TPS">
                      {tps === null ? <span className="mut">—</span> : tps.toFixed(1)}
                    </td>
                    <td className="num" data-l="CPU">
                      {cpu === null || cpu === undefined ? <span className="mut">—</span> : `${fmtNum(cpu)}%`}
                    </td>
                    <td className="num c-ram" data-l="RAM">
                      <span className="ram">
                        <span className={`meter ${meterCls(pct)}`} title={`RAM ${fmtNum(used)}/${fmtNum(limit)} MB`}>
                          <i style={{ width: `${Math.min(100, pct)}%` }} />
                        </span>
                        <span>
                          {fmtNum(used)}/{fmtNum(limit)}
                        </span>
                      </span>
                    </td>
                  </>
                ) : (
                  <td className="num" data-l="Statistik live" colSpan={3}>
                    <span className="mut">tidak aktif</span>
                  </td>
                )}
                <td className="acts" data-l="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {!isOn(row.status) && !row.error ? (
                    <button
                      type="button"
                      className="p"
                      disabled={starting !== null}
                      title={`Nyalakan ${row.name}`}
                      style={{ marginRight: 6 }}
                      onClick={() => void startOne(row)}
                    >
                      {starting === row.id ? "…" : "Mulai"}
                    </button>
                  ) : null}
                  <Link className="btn" href={`/servers/${encodeURIComponent(row.id)}`}>
                    Detail
                  </Link>
                  {withDelete ? (
                    <button
                      type="button"
                      className="d"
                      style={{ marginLeft: 6 }}
                      title="Hapus server"
                      onClick={() => onDelete?.(row)}
                    >
                      Hapus
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
