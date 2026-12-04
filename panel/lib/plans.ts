// Paket jualan — satu sumber untuk /order, /saldo, persetujuan owner, dan kuota saat provisioning.
// Harga di sini (price_idr) adalah yang dipotong dari saldo klien. Ubah angkanya di sini saja.

export type PlanId = "test" | "dirt" | "wood" | "stone" | "iron" | "gold" | "diamond" | "netherite";

export type Plan = {
  id: PlanId;
  name: string;
  heap_mb: number;
  /** Batas systemd (heap + 768 MB untuk JVM/OS). */
  ram_mb: number;
  /** 100% = 1 core penuh. */
  cpu_pct: number;
  /** Jatah storage NVMe (GB). */
  storage_gb: number;
  slots: number;
  /** Harga per bulan (Rupiah). */
  price_idr: number;
  best: string;
};

export const PLANS: Plan[] = [
  {
    // Paket uji internal: spek paling kecil supaya bisa dicoba di node 2 GB.
    id: "test",
    name: "Test (Uji Coba)",
    heap_mb: 512,
    // 512 heap + 512 untuk JVM/metaspace. Sengaja di bawah pola heap+768 supaya
    // masih lolos cek "RAM bebas ≥ ram_mb + NODE_HEADROOM_MB" di node 2 GB.
    ram_mb: 1024,
    cpu_pct: 50,
    storage_gb: 2,
    slots: 2,
    price_idr: 1000,
    best: "1 – 2 Pemain • Paket uji coba, bukan untuk produksi",
  },
  {
    id: "dirt",
    name: "Dirt (Starter)",
    heap_mb: 1024,
    ram_mb: 1792,
    cpu_pct: 100,
    storage_gb: 5,
    slots: 5,
    price_idr: 8000,
    best: "2 – 5 Pemain • Bedrock Vanilla / Testing / BungeeCord Proxy",
  },
  {
    id: "wood",
    name: "Wood (Basic)",
    heap_mb: 2048,
    ram_mb: 2816,
    cpu_pct: 100,
    storage_gb: 10,
    slots: 10,
    price_idr: 16000,
    best: "5 – 10 Pemain • Java Paper/Purpur (1–5 Plugin ringan) atau Bedrock",
  },
  {
    id: "stone",
    name: "Stone (Standard)",
    heap_mb: 3072,
    ram_mb: 3840,
    cpu_pct: 150,
    storage_gb: 15,
    slots: 15,
    price_idr: 24000,
    best: "10 – 15 Pemain • Java Paper/Purpur (Plugin menengah) atau Crossplay (GeyserMC)",
  },
  {
    id: "iron",
    name: "Iron (Plus)",
    heap_mb: 4096,
    ram_mb: 4864,
    cpu_pct: 200,
    storage_gb: 20,
    slots: 25,
    price_idr: 32000,
    best: "15 – 25 Pemain • Survival Multiplayer (SMP), Plugin lengkap, atau Modpack ringan",
  },
  {
    id: "gold",
    name: "Gold (Pro)",
    heap_mb: 6144,
    ram_mb: 6912,
    cpu_pct: 250,
    storage_gb: 30,
    slots: 35,
    price_idr: 48000,
    best: "25 – 35 Pemain • SMP ramai, banyak plugin, atau Modpack (Fabric/Forge) menengah",
  },
  {
    id: "diamond",
    name: "Diamond (Ultra)",
    heap_mb: 8192,
    ram_mb: 8960,
    cpu_pct: 300,
    storage_gb: 40,
    slots: 50,
    price_idr: 64000,
    best: "35 – 50 Pemain • Server Komunitas, Minigames, atau Modpack berat (RLCraft, dll.)",
  },
  {
    id: "netherite",
    name: "Netherite (Max)",
    heap_mb: 12288,
    ram_mb: 13056,
    cpu_pct: 400,
    storage_gb: 60,
    slots: 80,
    price_idr: 95000,
    best: "50 – 80+ Pemain • Server Publik skala besar / Multi-world",
  },
];

export function planById(id: string): Plan | null {
  return PLANS.find((p) => p.id === id) ?? null;
}

export function rupiah(n: number): string {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

/** Sisa RAM yang harus tetap lega di node supaya server lain tidak tercekik. */
export const NODE_HEADROOM_MB = 256;
