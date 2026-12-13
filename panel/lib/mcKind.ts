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

/**
 * Nama loader/software server: `fabric`, `paper`, `bedrock`, `vanilla`, …
 *
 * Dipakai sebagai label DAN sebagai kunci sumber versi. Dulu Fabric/Forge
 * dilipat jadi "vanilla" karena keduanya memakai daftar rilis Mojang — akibatnya
 * panel menulis "Software: vanilla" untuk server Fabric. Sekarang loader
 * dikembalikan apa adanya; `versionSource()` yang memilih sumber daftar versi.
 */
export function softwareOf(hay: string): string {
  const h = hay.toLowerCase();
  if (h.includes("bedrock")) return "bedrock";
  if (h.includes("purpur")) return "purpur";
  if (h.includes("paper")) return "paper";
  if (h.includes("spigot")) return "spigot";
  if (h.includes("neoforge")) return "neoforge";
  if (h.includes("forge")) return "forge";
  if (h.includes("fabric")) return "fabric";
  if (h.includes("quilt")) return "quilt";
  if (h.includes("velocity")) return "velocity";
  if (h.includes("bungeecord")) return "bungeecord";
  return "vanilla";
}

/** Sumber daftar versi MC untuk software ini — bukan label yang dilihat user. */
export function versionSource(software: string): string {
  const sw = software.toLowerCase();
  if (sw === "bedrock" || sw === "purpur" || sw === "paper") return sw;
  // Fabric/Forge/NeoForge/Quilt/Spigot/Vanilla merilis mengikuti versi Mojang.
  return "vanilla";
}

/** Label tab: "Plugins" untuk Paper, "Mods" untuk Fabric, "Mods / Plugins" bila tak jelas. */
export function kindLabel(kind: McKind): string {
  return kind === "plugin" ? "Plugins" : kind === "mod" ? "Mods" : "Mods / Plugins";
}
