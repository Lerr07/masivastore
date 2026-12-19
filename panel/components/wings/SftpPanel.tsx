"use client";

// Tab SFTP: menampilkan kredensial SFTP satu server.
//
// Wings menjalankan server SFTP sendiri di node (port `nodes.sftp_port`) dan
// memverifikasi tiap login ke panel lewat POST /api/remote/sftp/auth.
// Jadi tidak ada daemon tambahan di panel — panel hanya memberi tahu
// host/port/username dan memastikan password = password akun panel.

import { useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines } from "@/components/ui/States";

type Info = {
  host: string;
  port: number;
  username: string;
  suffix: string;
  password_hint: string;
  enabled: boolean;
  address: string;
};

export function SftpPanel({ uuid }: { uuid: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/wings/sftp?uuid=${encodeURIComponent(uuid)}`);
        const j = (await res.json().catch(() => ({}))) as Info & { error?: string };
        if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
        setInfo(j);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [uuid]);

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={() => location.reload()} />;
  if (!info) return <SkeletonLines rows={3} />;

  const rows: Array<[string, string]> = [
    ["Host", info.host],
    ["Port", String(info.port)],
    ["Username", info.username],
    ["Password", "password akun panel Anda"],
  ];

  return (
    <Panel title="SFTP" sub={info.enabled ? "aktif" : "dimatikan admin"}>
      <div className="pad">
        {!info.enabled ? (
          <p className="hint" style={{ margin: "0 0 12px" }}>
            Admin mematikan SFTP untuk node ini. File tetap bisa diakses lewat tab Files.
          </p>
        ) : null}
        <p className="hint" style={{ margin: "0 0 12px" }}>
          {info.password_hint}
        </p>
        <table className="tbl" style={{ width: "100%", maxWidth: 560 }}>
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th style={{ textAlign: "left", width: 110 }}>{k}</th>
                <td className="mono">
                  {v}{" "}
                  {k !== "Password" ? (
                    <button className="s" type="button" onClick={() => void copy(k, v)}>
                      {copied === k ? "tersalin" : "salin"}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint" style={{ margin: "12px 0 0" }}>
          Klien: FileZilla / WinSCP → protokol <span className="mono">SFTP</span>, host{" "}
          <span className="mono">{info.host}</span>, port <span className="mono">{info.port}</span>. Akhiran{" "}
          <span className="mono">.{info.suffix}</span> di username menandai server ini — jangan diubah.
        </p>
      </div>
    </Panel>
  );
}
