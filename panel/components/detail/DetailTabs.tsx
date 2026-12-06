"use client";

// Tab detail. Aktifnya disimpan di URL (?tab=), bukan variabel global TAB —
// jadi refresh dan tombol back browser tetap masuk akal.

export const DETAIL_TABS = [
  { key: "console", label: "Console" },
  { key: "players", label: "Pemain" },
  { key: "mods", label: "Mods" }, // label di-render dinamis: "Plugins" untuk paper/purpur
  { key: "backups", label: "Backup" },
  { key: "schedules", label: "Schedules" }, // jadwal backup/restore terjadwal
  { key: "resource", label: "Resource" }, // hanya owner: disaring DetailTabs + route API
  { key: "settings", label: "Settings" },
  { key: "files", label: "Files" },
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
  role = "owner",
}: {
  active: DetailTabKey;
  onChange: (key: DetailTabKey) => void;
  loader?: string;
  role?: "owner" | "member";
}) {
  // Tab Resource (jatah RAM/CPU) hanya untuk pemilik panel.
  const tabs = DETAIL_TABS.filter((t) => t.key !== "resource" || role === "owner");
  return (
    <div className="tabs" role="tablist" aria-label="Tab server">
      {tabs.map((tab) => (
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
