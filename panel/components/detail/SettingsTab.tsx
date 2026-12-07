"use client";

// Tab Pengaturan — titik paling rawan di seluruh panel.
//
// Aturan DESIGN.md: "The 5-second refresh must never re-render this tab while editing."
// Caranya bukan menahan refresh, tapi memisahkan sumber data:
//   - `useFetch` mengambil /properties SEKALI (URL-nya stabil, jadi poll 5 detik di
//     provider tidak memicunya);
//   - nilai form hidup di state lokal komponen ini, tidak diturunkan dari `rows`.
// Hasilnya: tabel server di belakang boleh berdenyut tiap 5 detik, form tidak tersentuh.

import { useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useServers } from "@/components/providers/ServersProvider";
import { PROP_ENUM, PROP_LOCKED, PROP_ORDER, groupOf, labelOf } from "@/lib/serverProperties";
import type { ServerRow } from "@/lib/types";

type Prop = { key: string; value: string };
type Payload = { items?: Prop[]; format?: string };

type SaveResult = { changed?: Record<string, string>; restart_needed?: boolean };

export function SettingsTab({ row, onChanged }: { row: ServerRow; onChanged: () => void }) {
  const { confirm, ui } = useConfirmDialog();
  const url = `/api/server/${encodeURIComponent(row.id)}/properties`;
  const { data, error, loading, reload } = useFetch<Payload>(url);
  const { show } = useToast();

  // Agent mengirim `format`; semua loader di sini memakai server.properties.
  const fileName = "server.properties";

  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { role } = useServers();
  const [domain, setDomain] = useState(row.domain ?? "");
  const saveDomain = async () => {
    setSaving(true);
    try {
      await jpost(`/api/servers/${encodeURIComponent(row.id)}`, { domain });
      show("domain disimpan");
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setSaving(false);
    }
  };

  // Snapshot dari server: satu-satunya saat form ditimpa.
  const base = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of data?.items ?? []) map[item.key] = item.value;
    return map;
  }, [data]);

  useEffect(() => {
    if (!data?.items) return;
    setValues(base);
  }, [base, data]);

  const dirtyKeys = Object.keys(values).filter((k) => values[k] !== base[k]);
  const dirty = dirtyKeys.length > 0;

  const groups = useMemo(() => {
    const buckets = new Map<string, Prop[]>();
    for (const item of data?.items ?? []) {
      const g = groupOf(item.key);
      const list = buckets.get(g) ?? [];
      list.push(item);
      buckets.set(g, list);
    }
    return PROP_ORDER.map((name) => ({ name, items: buckets.get(name) ?? [] })).filter((g) => g.items.length > 0);
  }, [data]);

  const save = async () => {
    if (!dirty) return show("tidak ada perubahan", "err");

    const changes: Record<string, string> = {};
    for (const key of dirtyKeys) changes[key] = values[key];

    setSaving(true);
    try {
      const res = await jpost<{ result?: SaveResult }>(url, { changes });
      const result = res.result ?? {};
      const count = Object.keys(result.changed ?? {}).length;
      show(`${count} pengaturan disimpan`);

      if (result.restart_needed && await confirm({
          title: "Perubahan baru berlaku setelah restart",
          detail: "Restart sekarang?",
          confirmLabel: "Restart sekarang",
        })) {
        await jpost(`/api/server/${encodeURIComponent(row.id)}/action`, { action: "restart" });
        show("restart dikirim");
      }

      reload();
      onChanged();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {ui}
    <Panel
      title="Settings dunia"
      sub={fileName}
      right={
        <>
          {dirty ? <span className="chip p">{dirtyKeys.length} perubahan belum disimpan</span> : null}
          <button type="button" className="ghost" onClick={reload} disabled={saving || loading}>
            Muat ulang
          </button>
          <button type="button" className="p" onClick={() => void save()} disabled={!dirty || saving}>
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </>
      }
    >
      <div className="pad">
        {error ? (
          <ErrorBanner
            message={`${fileName} tidak terbaca: ${error}`}
            onRetry={reload}
          />
        ) : null}

        {loading && !data ? (
          <div className="skel" style={{ height: 120 }} />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {groups.map((group) => (
              <div className="set-group" key={group.name}>
                <h3>
                  {group.name} <span>{group.items.length}</span>
                </h3>
                <div className="set-grid">
                  {group.items.map((item) => {
                    const options = PROP_ENUM[item.key];
                    const locked = PROP_LOCKED[item.key];
                    const changed = values[item.key] !== base[item.key];
                    return (
                      <div className={changed ? "set dirty" : "set"} key={item.key}>
                        <label htmlFor={`prop-${item.key}`}>
                          {labelOf(item.key)}
                          {labelOf(item.key) !== item.key ? (
                            <span className="mut" style={{ marginLeft: 6, fontFamily: "var(--mono)", fontSize: 11.5 }}>
                              {item.key}
                            </span>
                          ) : null}
                          {locked ? (
                            <span className="chip" style={{ marginLeft: 6 }} title={locked}>
                              terkunci
                            </span>
                          ) : null}
                        </label>
                        {options ? (
                          <select
                            id={`prop-${item.key}`}
                            value={values[item.key] ?? ""}
                            disabled={Boolean(locked)}
                            title={locked}
                            onChange={(e) => setValues((prev) => ({ ...prev, [item.key]: e.target.value }))}
                          >
                            {options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`prop-${item.key}`}
                            type="text"
                            value={values[item.key] ?? ""}
                            disabled={Boolean(locked)}
                            title={locked}
                            onChange={(e) => setValues((prev) => ({ ...prev, [item.key]: e.target.value }))}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="hint" style={{ margin: "12px 0 0" }}>
          Perubahan pada online-mode, nama/seed world, dan view distance baru berlaku setelah restart.
          Kolom bertanda <b>terkunci</b> (port, RCON) sengaja tidak bisa diubah: nilai itu dipakai panel
          untuk menghubungi server, jadi mengubahnya dari sini akan memutus kendali panel.
        </p>
      </div>
    </Panel>

    {role === "owner" ? (
      <Panel title="Domain" sub="alamat khusus pemain">
        <div className="pad">
          <div className="btns">
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="play.domainmu.my.id"
              aria-label="Domain server"
              style={{ flex: 1 }}
            />
            <button className="p" type="button" disabled={saving} onClick={() => void saveDomain()}>
              {saving ? "Menyimpan…" : "Simpan"}
            </button>
          </div>
          <p className="hint" style={{ margin: "8px 0 0" }}>
            Kosongkan untuk kembali ke host:port. Arahkan DNS domain ini ke IP server (A record / SRV
            Minecraft) — panel hanya menyimpan labelnya.
          </p>
        </div>
      </Panel>
    ) : null}
  </>
  );
}
