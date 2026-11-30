"use client";

// Tab Bantuan: salin ringkasan diagnostik + 100 baris log terakhir (tanpa token/kredensial)
// plus panduan cepat mengatasi masalah umum.

import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { copyText } from "@/lib/clipboard";
import { addrOf, isOn } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

export function HelpTab({ row }: { row: ServerRow }) {
  const { show } = useToast();
  const rawLog = Array.isArray(row.status?.log) ? (row.status.log as string[]) : [];
  const last100 = rawLog.slice(-100);

  const buildReport = () => {
    const st = row.status;
    const lines = [
      `Server   : ${row.name} (${row.id})`,
      `Alamat   : ${addrOf(row)}`,
      `Software : ${st?.loader ?? "?"} ${st?.mc_version ?? ""}`.trim(),
      `Status   : ${isOn(st) ? "running" : st?.service ?? "unknown"}${row.error ? ` | error: ${row.error}` : ""}`,
      `RAM      : ${st?.mem_used ?? "?"} / ${st?.mem_limit ?? "?"} MB`,
      `Pemain   : ${Array.isArray(st?.players) ? st.players.length : 0} / ${st?.max_players ?? "?"}`,
      "",
      `--- Log terakhir (${last100.length} baris) ---`,
      ...(last100.length ? last100 : ["(log kosong)"]),
    ];
    return lines.join("\n");
  };

  const copyReport = async () => {
    try {
      await copyText(buildReport());
      show(`ringkasan + ${last100.length} baris log disalin`);
    } catch {
      show("gagal menyalin otomatis — blok teks di bawah lalu salin manual", "err");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Panel
        title="Bantuan & Diagnostik"
        sub={`${last100.length} baris log terakhir`}
        right={
          <button type="button" className="p" onClick={() => void copyReport()}>
            Salin ringkasan & log
          </button>
        }
      >
        <div className="pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="mut" style={{ margin: 0 }}>
            Kalau server error atau gagal menyala, klik <b>Salin ringkasan &amp; log</b> lalu kirim ke admin lewat WhatsApp.
            Ringkasan hanya memuat status dan log — tanpa password atau token.
          </p>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--ink-2)", fontSize: 12.5, lineHeight: 1.65 }}>
            <li>
              <b>Server langsung mati setelah Start:</b> cek log di bawah; paling sering karena mod tidak cocok dengan versi Minecraft atau butuh mod dependensi (mis. Fabric API).
            </li>
            <li>
              <b>Teman tidak bisa masuk:</b> pastikan status <i>running</i>, alamat <span className="mono">{addrOf(row)}</span> benar, dan kalau <i>whitelist</i> aktif tambahkan namanya dari Console (<span className="mono">whitelist add NamaPemain</span>).
            </li>
            <li>
              <b>TPS turun / patah-patah:</b> kurangi <i>view-distance</i> di tab Pengaturan lalu restart server.
            </li>
          </ul>
        </div>
      </Panel>

      <div className="term">
        <div className="term-bar">
          <b>Pratinjau log (maks. 100 baris)</b>
          <span className="term-meta">{row.name}</span>
        </div>
        <pre className="term-log">{last100.length ? last100.join("\n") : "(belum ada log untuk server ini)"}</pre>
      </div>
    </div>
  );
}
