// Versi Java = docker image yolks. Server Minecraft gagal start paling sering
// karena kombinasi MC ↔ Java, bukan karena jar-nya salah.

export type JavaImage = { major: number; label: string; image: string };

const B = "ghcr.io/pterodactyl/yolks:java_";

/** Urut dari terbaru. Semua ini ada di `docker_images` egg Paper & Fabric. */
export const JAVA_IMAGES: JavaImage[] = [25, 24, 23, 22, 21, 17, 16, 11, 8].map((major) => ({
  major,
  label: `Java ${major}`,
  image: `${B}${major}`,
}));

/** Java mayor dari tag image: `…:java_21`, `…/jdk-17`, `…:openjdk_11` → 21/17/11. */
export function javaOfImage(image: string | null | undefined): number | null {
  if (!image) return null;
  const m = /(?:java|jdk|openjdk)[_-]?(\d{2})\b/i.exec(image) ?? /\b(?:java|jdk)(\d{2})\b/i.exec(image);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parseMc(mc: string | null | undefined): { a: number; b: number; c: number } | null {
  if (!mc) return null;
  const m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(mc.trim());
  if (!m) return null;
  return { a: Number(m[1]), b: Number(m[2] ?? 0), c: Number(m[3] ?? 0) };
}

/**
 * Java yang dibutuhkan versi MC itu.
 *
 * Bukti lapangan: Fabric/Purpur 1.21+ di Temurin 25 SIGSEGV di
 * `Reflection::verify_class_access`, jadi 21 adalah baseline aman untuk semua
 * versi baru — termasuk skema 26.x. Java 8 hanya untuk 1.16.5 ke bawah.
 */
export function recommendedJava(mc: string | null | undefined): number | null {
  const p = parseMc(mc);
  if (!p) return null;
  if (p.a >= 2) return 21; // skema versi baru (26.x)
  if (p.a !== 1) return null;
  if (p.b >= 21) return 21;
  if (p.b === 20) return p.c >= 5 ? 21 : 17; // 1.20.5 mulai wajib Java 21
  if (p.b >= 17) return 17;
  return 8; // 1.16.5 dan lebih lama
}

/** Peringatan kombinasi MC ↔ Java, atau null kalau wajar. */
export function javaWarning(mc: string | null | undefined, major: number | null): string | null {
  const rec = recommendedJava(mc);
  if (!rec || !major) return null;
  if (major < rec) {
    return `MC ${mc} butuh Java ${rec} atau lebih baru — Java ${major} akan gagal start (Unsupported class file major version).`;
  }
  if (major > rec) {
    return `Java ${major} lebih baru dari rekomendasi ${rec}. Bila server gagal start (SIGSEGV di Reflection::verify_class_access), turunkan ke Java ${rec}.`;
  }
  return null;
}
