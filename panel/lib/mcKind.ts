// Jenis server (plugin/mod) dari nama egg + docker image. Satu tempat, dipakai
// server & klien supaya label tab dan folder jar tidak pernah berbeda pendapat.

export type McKind = "plugin" | "mod" | null;

type Loader = { kind: Exclude<McKind, null>; loader: string; dir: string };

const LOADERS: Array<[string, Loader]> = [
  ["purpur", { kind: "plugin", loader: "purpur", dir: "plugins" }],
  ["paper", { kind: "plugin", loader: "paper", dir: "plugins" }],
  ["spigot", { kind: "plugin", loader: "spigot", dir: "plugins" }],
  ["bukkit", { kind: "plugin", loader: "bukkit", dir: "plugins" }],
  ["velocity", { kind: "plugin", loader: "velocity", dir: "plugins" }],
  ["bungeecord", { kind: "plugin", loader: "bungeecord", dir: "plugins" }],
  ["neoforge", { kind: "mod", loader: "neoforge", dir: "mods" }],
  ["forge", { kind: "mod", loader: "forge", dir: "mods" }],
  ["fabric", { kind: "mod", loader: "fabric", dir: "mods" }],
  ["quilt", { kind: "mod", loader: "quilt", dir: "mods" }],
];

/** null = Bedrock/Vanilla: tidak memuat jar. */
export function loaderOf(hay: string): Loader | null {
  const h = hay.toLowerCase();
  if (h.includes("bedrock") || h.includes("vanilla")) return null;
  for (const [needle, info] of LOADERS) if (h.includes(needle)) return info;
  return null;
}

/** Nama software untuk daftar versi (lib/mcVersions.listVersions). */
export function softwareOf(hay: string): string {
  const h = hay.toLowerCase();
  if (h.includes("bedrock")) return "bedrock";
  if (h.includes("purpur")) return "purpur";
  if (h.includes("paper")) return "paper";
  // Vanilla/Fabric/Forge/Spigot semuanya memakai daftar versi rilis Mojang.
  return "vanilla";
}

/** Label tab: "Plugins" untuk Paper, "Mods" untuk Fabric, "Mods / Plugins" bila tak jelas. */
export function kindLabel(kind: McKind): string {
  return kind === "plugin" ? "Plugins" : kind === "mod" ? "Mods" : "Mods / Plugins";
}
