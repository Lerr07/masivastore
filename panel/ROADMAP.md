# ROADMAP — dari panel homelab ke layanan jual server

Status: dipakai untuk diri sendiri sekarang; target: publik, berbayar, multi-pelanggan.

## Keputusan arsitektur (sudah diputuskan)

- **Bukan 1 LXC per server.** Satu LXC = satu **node** yang menampung banyak server.
- Batas per server pakai systemd cgroups, semantik sama dengan game panel:
  `CPUQuota=100%` = 1 core, `CPUQuota=300%` = 3 core (boleh overcommit terhadap core fisik),
  `MemoryMax=<paket>M` = RAM server. Sudah diverifikasi berlaku di LXC ini
  (`CPUQuotaPerSecUSec` berubah sesuai persen, `MemoryMax` ditegakkan, `MemoryCurrent` terbaca).
- Isolasi proses antar pelanggan: user systemd terpisah per server (`mc-<slug>`), folder
  `/opt/mc-servers/<slug>`, port dialokasikan agent (`_free_port`).
- Panel publik **tidak boleh** memegang token agent semua node. Portal klien dipisah dari
  panel operator saat port dibuka ke internet.

## Sudah selesai

- Auth: `users`, `grants`, `sessions` (token opaque, sha256), `MC_AUTH=1` opt-in,
  rate limit login, `canAccess()` per server (view/operate), route owner-only `(owner)`.
- `servers.owner_id` (migrasi otomatis) + CLI `scripts/user.mjs own|grant|sessions`.
- Restore backup: agent `POST /restore {name, dry}` — stop, snapshot `pre-restore-*.tar.gz`,
  tukar direktori tingkat atas, start. Panel: tombol **Pulihkan** di tab Backup.
  Drill nyata ke Purbalingga berhasil (stop → snapshot → tukar world → "Done (1.105s)").
- Kuota CPU/RAM per server: agent `GET /node` (core, RAM, disk, jatah per unit) dan
  `POST /resources {cpu_pct}` menulis `CPUQuota=<pct>%` (100% = 1 core) + `MemoryMax`.
  Panel: `/api/hosts` sekarang membawa `capacity` per node (alloc/free).

## Berikutnya (urutan kerja)

1. ✅ **Kapasitas node** — agent `GET /node` + `POST /resources {cpu_pct}`; panel:
   `/api/hosts` membawa `capacity`; UI: kolom kapasitas di halaman Node, field
   "Jatah CPU (%)" di tab Resource, pre-check RAM di wizard `/new`.
   Diverifikasi lewat UI: CPU 100% → unit `CPUQuota=100%` + restart, lalu dikembalikan.

2. ✅ **Onboarding (pemilik + kuota saat lahir)** — wizard punya field Jatah CPU (%) dan
   Pemilik (dari `GET /api/users`); `POST /api/provision` meneruskan `cpu_pct` + `owner_id`;
   agent menulis `MemoryMax` dan `CPUQuota` ke unit **saat server dibuat**, bukan disusulkan.
   Diuji nyata di `.63`: dua server (100% dan 200% CPU) hidup berdampingan di satu node,
   `CPUQuotaPerSecUSec` = `1s` dan `2s`, `MemoryMax=1792M`, `owner_id` terisi otomatis.

- **Jual otomatis lewat saldo**: klien ajukan top-up di `/saldo` -> owner verifikasi di `/topups`
  -> saldo masuk (tercatat di tabel `balance_ledger`) -> pesanan di `/order` memotong saldo sesuai paket
  (`price_idr` di `lib/plans.ts`) dan provisioning langsung jalan tanpa klik owner. Bila tidak ada node
  yang muat, saldo dikembalikan otomatis. Pengingat perpanjangan bulanan belum ada.

## Catatan operasional

- Provisioning pertama di node baru mengunduh JDK (±190 MB); di koneksi rumahan ini
  makan ~15 menit dan progres berhenti di "menyiapkan Java". Node berikutnya cepat
  karena JDK sudah ada di `/opt/java`.
- Server lama (`Purbalingga`, `iamkampus`) belum punya pemilik: set dengan
  `node scripts/user.mjs own <server> <user>` setelah akun klien pertama dibuat.

3. ✅ **Portal publik (Next.js, ekspor statis)** — `http://192.168.1.30:8081`, LXC 102.
   Sumber: `/opt/mc-portal` di LXC 100 (bukan di panel). `output:"export"` → hasil build
   adalah HTML/CSS/JS biasa di `/var/www/mc-portal`, jadi nginx melayani tanpa proses Node
   dan tanpa token agent. Halaman: `/`, `/paket/`, `/cara-order/`, `/panduan/`, `/faq/`,
   `/syarat/`, plus `robots.txt` + `sitemap.xml` yang dihasilkan dari `app/robots.js`
   dan `app/sitemap.js`.
   SEO: metadata per halaman (title/description/canonical unik), Open Graph + Twitter card
   dengan `og.png` 1200×630, JSON-LD Organization/WebSite di layout dan FAQPage di `/faq/`,
   `lang="id"`, teks lengkap ada di HTML (server-rendered saat build) sehingga bisa dibaca crawler.
   Perbarui: `cd /opt/mc-portal && npm run build && rm -rf /var/www/mc-portal/*`
   lalu salin `out/` ke LXC 102.

4. 🟡 **Login Supabase/Google (kode siap, provider belum aktif)** — panel punya
   `lib/supabase-browser.ts`, `app/auth/callback/page.tsx`, `app/api/auth/supabase/route.ts`.
   Alur: Google → Supabase JWT → route panel memverifikasi token ke
   `GET /auth/v1/user` (bukan percaya klaim browser) → email dicocokkan ke user panel
   → sesi panel biasa. Tombol "Masuk dengan Google" hanya muncul kalau
   `GET /auth/v1/settings` melaporkan `external.google = true`.
   Diuji: token kosong 400, token palsu 401, halaman callback 200.
   BELUM bisa dipakai: project Supabase belum mengaktifkan provider apa pun
   (`/auth/v1/authorize?provider=google` → 400 "provider is not enabled").
   Yang harus dilakukan pemilik akun: buat OAuth client di Google Cloud Console
   (redirect `https://ywwtbvlxxudaaaoanwlb.supabase.co/auth/v1/callback`), isi
   Client ID/Secret di Supabase → Authentication → Providers → Google, lalu
   tambahkan `http://192.168.1.45:8080/auth/callback` di Redirect URLs.

## Catatan login panel

- `MC_AUTH=0` = gerbang login mati (dipakai saat deploy/rollback agar operator
  tidak terkunci). Untuk mengaktifkan: buat akun dulu, baru `MC_AUTH=1`.
- Akun owner `farrel` sudah ada; password-nya harus diset sendiri oleh pemilik
  (password yang diketik lewat alat otomatis disamarkan sebelum dijalankan).

## Sebelum portal bisa diakses publik

1. Port forward router: 80/443 → 192.168.1.30 (bukan ke panel operator).
2. Domain + sertifikat: `apt install certbot python3-certbot-nginx`, lalu
   `certbot --nginx -d domain-kamu` (port 443 sudah dibuka di ufw LXC 102).
3. Harga & nomor WhatsApp diisi di `CONFIG` dalam `index.html`.
4. `online-mode=true` untuk semua server yang dijual (syarat EULA).

## Temuan keamanan yang harus dibereskan sebelum publik

- `online-mode=false` di Purbalingga → siapa pun bisa masuk dengan nama apa pun.
  Untuk layanan berbayar WAJIB `online-mode=true` (juga syarat EULA Minecraft).
2. **Onboarding** — wizard mengisi `owner_id`, paket (cpu%/RAM/disk/slot), invoice manual.
3. **Portal publik terpisah** — auth sendiri, tanpa token agent; akses agent lewat API panel
   internal (LAN/VPN) dengan allowlist endpoint.
4. **HTTPS + reverse proxy** (`MC_HTTPS=1`), backup DB terjadwal + drill restore.
- Fitur klien selesai: isolasi owner_id di canAccess()/visibleServers(), halaman  (ganti password + daftar/akhiri sesi lain), tab **Akses** (undang teman by username/email persis tanpa daftar akun global), dan tab **Bantuan** (ringkasan diagnostik + 100 baris log terakhir).
5. **Fitur klien (lanjutan)** — jadwal/cron UI, akses teman UI, bantuan + kirim log, daftar mod sisi klien,
   OP/whitelist/ban dari panel.
6. **Operasional** — monitoring + alert server mati, backup offsite, reminder jatuh tempo,
   ToS/privasi/refund, `online-mode=true` wajib (patuh EULA; jangan jual server cracked).
