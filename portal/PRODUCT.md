# PRODUCT.md — MasivaStore Portal

## What it is
Portal publik (marketing) untuk MasivaStore — layanan sewa server Minecraft Java & Bedrock (Fabric & Paper) dengan panel kontrol sendiri (MC Manager) untuk kelola console, backup, mod, berkas, jadwal, dan akses teman.

## Audience
Pemain Minecraft (Indonesia) yang ingin main bareng teman tanpa jadi admin server penuh waktu. Pilih paket → isi formulir order → kirim via WhatsApp → terima akses panel.

## Core mechanism
Sewa server Minecraft dengan kuota (RAM/CPU/disk) yang ditegakkan sistem, dikelola lewat panel web (MC Manager). Harga portal adalah cermin 1:1 `panel/lib/plans.ts`.

## Surfaces
- `portal/` — Next.js, landing page publik (mode: **Persuade**). Route: `/`, `/paket/`, `/faq/`, `/panduan/`, `/cara-order/`, `/syarat/`, `/privasi/`, `/kontak/`.
- `panel/` — MC Manager (login, dashboard). Mode: **Operate**.

## Brand
- Nama: MasivaStore / Masiva Store
- Logo: `portal/public/brand/logo-192.png` (pixel-art monkey mascot + green shield, background hitam). Wordmark teks memakai Press Start 2P.
- Aksen: hijau sage `#7FAA5E` (satu-satunya aksen; teks di atasnya `#12180d`).
- Tipografi: Sora (UI/teks), Source Code Pro (label mono, log, angka).

## Content truth
- 7 paket /bln: Dirt 8.000 · Wood 16.000 · Stone 24.000 · Iron 32.000 · Gold 48.000 · Diamond 64.000 · Netherite 95.000.
- Wood (Basic) = paket unggulan ("paling pas"); semua kartu menampilkan 5 baris spesifikasi penuh.
- 1 panel untuk semua paket; tanpa biaya setup.
- Order: formulir → pesan siap kirim via WhatsApp; nomor dari env `NEXT_PUBLIC_WA` (tautan disembunyikan bila kosong).
- Platform: Java Edition **dan** Bedrock. Online-mode bisa diubah — akun resmi maupun non-premium (crack) didukung.
- Backup harian + pulihkan, console langsung, mod dari Modrinth, jadwal otomatis.

## Constraints
- Pertahankan konten, harga, fungsi, alur order.
- Jangan hapus logo/brand.
- Satu aksen saja: `#7FAA5E`. Jangan tambah warna aksen kedua.
- Portal berjalan sebagai `next start` (server Node), bukan static export — build lokal lalu kirim `.next` karena RAM VPS 1,9 GB tidak cukup untuk `next build`.
- Build harus hijau; verifikasi dengan `detect` Impeccable 0 temuan di 1440/390.
