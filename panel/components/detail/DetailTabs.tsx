"use client";

// Tab detail. Aktifnya disimpan di URL (?tab=), bukan variabel global TAB —
// jadi refresh dan tombol back browser tetap masuk akal.

export const DETAIL_TABS = [
  { key: "console", label: "Console" },
  { key: "players", label: "Pemain" },
  { key: "mods", label: "Mods" }, // label di-render dinamis: "Plugins" untuk paper/purpur
  { key: "backups", label: "Backup" },
  { key: "resource", label: "Resource" },
  { key: "settings", label: "Pengaturan" },
  { key: "files", label: "Berkas" },
  { key: "version", label: "Versi" },
  { key: "access", label: "Akses" },
  { key: "help", label: "Bantuan" },
] as const;

export type DetailTabKey = (typeof DETAIL_TABS)[number]["key"];

export function isDetailTab(value: string | null): value is DetailTabKey {
  return DETAIL_TABS.some((t) => t.key === value);
}

export const PLUGIN_LOADERS = new Set(["paper", "purpur", "spigot", "bukkit"]);

export function DetailTabs({
  active,
  onChange,
  loader,
}: {
  active: DetailTabKey;
  onChange: (key: DetailTabKey) => void;
  loader?: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label="Tab server">
      {DETAIL_TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          className={tab.key === active ? "on" : undefined}
          onClick={() => onChange(tab.key)}
        >
          {tab.key === "mods" && loader && PLUGIN_LOADERS.has(loader.toLowerCase()) ? "Plugins" : tab.label}
        </button>
      ))}
    </div>
  );
}
