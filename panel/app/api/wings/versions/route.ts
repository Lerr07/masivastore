// GET /api/wings/versions?software=paper|purpur|vanilla|bedrock → { versions }
// Daftar versi MC untuk dropdown pemesanan (tanpa perlu server dulu).

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { listVersions } from "@/lib/mcVersions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Yang divalidasi adalah NAMA SOFTWARE, bukan sumber daftar versinya: Fabric/Forge
// memakai rilis Mojang tetapi tetap disebut fabric/forge, supaya panel tidak
// memberi tahu klien bahwa server Fabric-nya "vanilla".
const KNOWN = new Set([
  "paper",
  "purpur",
  "spigot",
  "bukkit",
  "vanilla",
  "fabric",
  "forge",
  "neoforge",
  "quilt",
  "velocity",
  "bungeecord",
  "bedrock",
]);

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const wanted = (new URL(req.url).searchParams.get("software") ?? "paper").toLowerCase();
  if (!KNOWN.has(wanted)) return NextResponse.json({ error: "software tidak dikenal" }, { status: 400 });
  try {
    return NextResponse.json({ software: wanted, versions: await listVersions(wanted) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
