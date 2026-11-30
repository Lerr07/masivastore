// GET /api/versions?software=paper — daftar versi untuk form pesanan portal.
// Portal ini tidak bicara ke panel, jadi ambil langsung dari sumber resmi,
// dengan cache 10 menit supaya tidak memukul API Mojang/PaperMC tiap muat halaman.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CACHE = new Map();
const TTL_MS = 10 * 60_000;

async function jsonGet(url, ms = 15_000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
    headers: { "User-Agent": "mc-portal/1.0" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari ${new URL(url).host}`);
  return res.json();
}

export async function GET(request) {
  const software = (new URL(request.url).searchParams.get("software") || "vanilla").toLowerCase();
  const hit = CACHE.get(software);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return Response.json({ versions: hit.versions });
  }

  try {
    let versions = [];
    if (software === "bedrock") {
      versions = [];
    } else if (software === "paper") {
      // api.papermc.io/v2 sunset (410) — pakai API v3 fill.papermc.io.
      const data = await jsonGet("https://fill.papermc.io/v3/projects/paper/versions");
      const ids = (data.versions || [])
        .map((v) => (typeof v === "string" ? v : v.version?.id || ""))
        .filter(Boolean);
      versions = [...new Set(ids)].filter((v) => /^\d+(\.\d+)*$/.test(v));
    } else if (software === "purpur") {
      const data = await jsonGet("https://api.purpurmc.org/v2/purpur");
      versions = [...(data.versions || [])].reverse();
    } else {
      const data = await jsonGet("https://launchermeta.mojang.com/mc/game/version_manifest_v2.json");
      versions = (data.versions || []).filter((v) => v.type === "release").map((v) => v.id);
    }
    CACHE.set(software, { at: Date.now(), versions });
    return Response.json({ versions }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ versions: [], error: e.message || String(e) }, { status: 502 });
  }
}
