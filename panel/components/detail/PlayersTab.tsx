"use client";

// Tab Pemain: daftar pemain online + moderasi lewat RCON.
// Aksi hanya tersedia saat server hidup; pilihan pemain hilang sendiri kalau ia keluar.

import { useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { jpost } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { addrOf, playersOf } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

type Mod = { sub: "op" | "deop" | "kick" | "heal" | "feed" | "clear" | "gm"; arg?: string };

const GROUPS: Array<{ label: string; items: Array<{ mod: Mod; text: string; danger?: boolean }> }> = [
  {
    label: "Moderasi",
    items: [
      { mod: { sub: "op" }, text: "OP" },
      { mod: { sub: "deop" }, text: "Cabut OP" },
      { mod: { sub: "kick" }, text: "Kick", danger: true },
    ],
  },
  {
    label: "Status",
    items: [
      { mod: { sub: "heal" }, text: "Isi darah" },
      { mod: { sub: "feed" }, text: "Isi makan" },
      { mod: { sub: "clear" }, text: "Kosongkan inv" },
    ],
  },
  {
    label: "Mode",
    items: [
      { mod: { sub: "gm", arg: "creative" }, text: "Creative" },
      { mod: { sub: "gm", arg: "survival" }, text: "Survival" },
    ],
  },
];

export function PlayersTab({ row, running }: { row: ServerRow; running: boolean }) {
  const { refresh } = useServers();
  const { show } = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const players = playersOf(row);
  const active = selected && players.includes(selected) ? selected : null;

  const act = async (mod: Mod, label: string) => {
    if (!active || busy) return;
    setBusy(label);
    try {
      const res = await jpost<{ output?: string }>(`/api/server/${encodeURIComponent(row.id)}/action`, {
        action: "player",
        name: active,
        sub: mod.sub,
        arg: mod.arg ?? "",
      });
      show(`${label} ${active}${res.output ? `: ${res.output}` : ""}`);
      setTimeout(refresh, 700);
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const copyAddress = async () => {
    const addr = addrOf(row);
    try {
      await copyText(addr);
      show(`alamat disalin: ${addr}`);
    } catch {
      show(`salin manual: ${addr}`, "err");
    }
  };

  return (
    <Panel title="Pemain online" sub={`${players.length}${row.status?.max_players ? ` / ${row.status.max_players}` : ""} pemain`}>
      <div className="pad">
        {players.length === 0 ? (
          <div className="empty">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-3.3 3.1-6 7-6s7 2.7 7 6" />
            </svg>
            <b>{running ? "Belum ada pemain online" : "Server sedang berhenti"}</b>
            <p>
              {running
                ? `Bagikan alamat ${addrOf(row)} supaya teman bisa masuk.`
                : "Nyalakan server dulu — pemain yang masuk akan muncul di sini."}
            </p>
            <button type="button" onClick={() => void copyAddress()} style={{ marginTop: 4 }}>
              Salin alamat server
            </button>
          </div>
        ) : (
          <>
            <div className="chips">
              {players.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="pchip"
                  aria-pressed={name === active}
                  onClick={() => setSelected(name === active ? null : name)}
                >
                  <PlayerAvatar name={name} size={22} />
                  <span>{name}</span>
                </button>
              ))}
            </div>

            {active ? (
              <div className="pact">
                <div className="pact-h">
                  <span className="chip p">
                    <PlayerAvatar name={active} size={18} />
                    <span>{active}</span>
                  </span>
                  <span className="mut">aksi untuk pemain ini</span>
                </div>

                {GROUPS.map((group) => (
                  <div className="pact-g" key={group.label}>
                    <span className="lbl">{group.label}</span>
                    {group.items.map((item) => (
                      <button
                        key={item.text}
                        type="button"
                        className={item.danger ? "d" : undefined}
                        disabled={!running || busy !== null}
                        title={running ? undefined : "Server berhenti"}
                        onClick={() => void act(item.mod, item.text)}
                      >
                        {busy === item.text ? "…" : item.text}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}

            <p className="hint" style={{ margin: "12px 0 0" }}>
              {running
                ? active
                  ? ""
                  : "Klik nama pemain untuk aksi."
                : "Server berhenti — aksi pemain tidak tersedia."}
            </p>
          </>
        )}
      </div>
    </Panel>
  );
}
