import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Panel ini self-hosted di LXC yang sama dengan manager.py lama.
  // Semua route butuh Node runtime (fs, child_process, node:sqlite, streaming) — jangan pernah edge.
  // Sengaja TANPA output:"standalone": deploy memakai `next start` dengan node_modules
  // (lihat deploy/mc-dash-next.service), dan mode standalone justru memperingatkan itu.
  reactStrictMode: true,
 allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
