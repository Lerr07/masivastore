// Daftar versi Minecraft per software, diambil panel sendiri — bukan lewat agent.
//
// Kenapa: wizard dulu memakai `/api/server/<id>/prov/versions`, yang butuh server
// terdaftar. Saat membuat server PERTAMA belum ada server sama sekali, jadi daftar
// versi tidak pernah muncul. Sumber versi (Mojang/PaperMC/PurpurMC) adalah API
// publik — tidak ada alasan bergantung pada agent.

export type PerfItem = { slug: string; file?: string; reason?: string; available?: boolean };

const CACHE = new Map<string, { at: number; versions: string[] }>();
const TTL_MS = 10 * 60_000;

export const PERF_MODS = ["lithium", "ferrite-core", "krypton", "c2me-fabric", "vmp-fabric"];
export const PERF_PLUGINS = ["spark", "chunky"];
export const PLUGIN_LOADERS = new Set(["paper", "purpur", "spigot", "bukkit"]);

async function jsonGet<T>(url: string, ms = 15_000): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
    headers: { "User-Agent": "mc-dash/2.0" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari ${new URL(url).host}`);
  return (await res.json()) as T;
}

/** Versi rilis, terbaru lebih dulu. Kosong untuk software yang tidak memakai jar Java. */
export async function listVersions(software: string): Promise<string[]> {
  const sw = (software || "vanilla").toLowerCase();
  const hit = CACHE.get(sw);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.versions;

  let versions: string[] = [];
  if (sw === "bedrock") {
    // PowerNukkitX: satu-satunya channel rilis yang stabil; tag-nya versi x.y.z.
    // Tanpa fallback daftar kosong membuat wizard buntu di langkah Versi.
    try {
      const rel = await jsonGet<Array<{ tag_name?: string; prerelease?: boolean; draft?: boolean }>>(
        "https://api.github.com/repos/PowerNukkitX/PowerNukkitX/releases?per_page=30",
      );
      versions = rel
        .filter((r) => !r.prerelease && !r.draft)
        .map((r) => (r.tag_name ?? "").trim())
        .filter((v) => /^\d+\.\d+\.\d+$/.test(v));
    } catch {
      versions = [];
    }
    if (!versions.length) versions = ["3.0.6"];
  } else if (sw === "paper") {
    // api.papermc.io/v2 sudah sunset (HTTP 410); v3 memakai fill.papermc.io.
    const data = await jsonGet<{
      versions?: Array<{ version?: { id?: string } } | string>;
    }>("https://fill.papermc.io/v3/projects/paper/versions");
    const ids = (data.versions ?? [])
      .map((v) => (typeof v === "string" ? v : v.version?.id ?? ""))
      .filter(Boolean);
    // Buang pra-rilis (26.3-rc-3, -pre-…) — wizard hanya menawarkan versi rilis.
    versions = [...new Set(ids)].filter((v) => /^\d+(\.\d+)*$/.test(v));
  } else if (sw === "purpur") {
    const data = await jsonGet<{ versions?: string[] }>("https://api.purpurmc.org/v2/purpur");
    versions = [...(data.versions ?? [])].reverse();
  } else {
    const data = await jsonGet<{ versions?: Array<{ id: string; type: string }> }>(
      "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json",
    );
    versions = (data.versions ?? []).filter((v) => v.type === "release").map((v) => v.id);
  }

  CACHE.set(sw, { at: Date.now(), versions });
  return versions;
}

/** Mod/plugin template performa + ketersediaan build untuk loader & versi itu. */
export async function perfSet(software: string, mc: string): Promise<PerfItem[]> {
  const sw = (software || "fabric").toLowerCase();
  if (!mc || sw === "vanilla" || sw === "bedrock") return [];
  const slugs = sw === "fabric" ? PERF_MODS : PERF_PLUGINS;
  const loaders = sw === "fabric" ? ["fabric"] : ["paper", "spigot", "bukkit", "purpur"];

  return Promise.all(
    slugs.map(async (slug): Promise<PerfItem> => {
      try {
        const query = new URLSearchParams({
          loaders: JSON.stringify(loaders),
          game_versions: JSON.stringify([mc]),
        }).toString();
        const versions = await jsonGet<
          Array<{ files?: Array<{ primary?: boolean; filename: string }> }>
        >(`https://api.modrinth.com/v2/project/${encodeURIComponent(slug)}/version?${query}`);
        const file = versions.flatMap((v) => v.files ?? []).find((f) => f.primary) ?? versions[0]?.files?.[0];
        return file
          ? { slug, file: file.filename, available: true }
          : { slug, available: false, reason: "belum ada build untuk versi ini" };
      } catch (e) {
        return { slug, available: false, reason: (e as Error).message };
      }
    }),
  );
}
