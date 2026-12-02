import type { MetadataRoute } from "next";

// Panel klien hanya untuk pemilik akun — tidak ada halaman publik yang perlu diindeks.
// Tanpa berkas ini Next menyajikan robots.txt bawaan yang membolehkan semua path.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", disallow: "/" }],
  };
}
