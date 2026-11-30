# MasivaStore

Dua aplikasi Next.js yang menjalankan MasivaStore:

| Folder | Aplikasi | Domain | Port lokal | systemd |
|---|---|---|---|---|
| `panel/` | Panel klien server Minecraft (login, dashboard, console, file, backup) | `panel.masivastore.my.id` | 8081 | `mc-dash-next` |
| `portal/` | Situs toko: beranda, paket, cara order, FAQ | `masivastore.my.id` | 8082 | `mc-portal` |

Repo ini adalah **salinan kode sumber** dari VPS `173.212.202.60`. Kalau VPS hilang/rusak, clone repo ini ke server baru lalu ikuti langkah di bawah.

## Yang TIDAK ada di repo

Sengaja dikecualikan (lihat `.gitignore`):

- `.env.local` / `.env.production` — berisi kunci Supabase. Ambil dari VPS lama atau buat ulang di dashboard Supabase.
- `data/` — database SQLite panel (`data/panel.db`): user, session, audit log, arsip backup.
- `node_modules/`, `.next/`, `.bak/` — hasil build & cadangan lokal.

Artinya: **kode pulih total, data user tidak.** Backup `data/panel.db` dan `.env` secara terpisah (mis. `scp root@vps:/opt/mc-dash-next/data/panel.db`).

## Restore di server baru

```bash
# 1. Prasyarat: Node 20+, nginx, dua user sistem
apt install -y nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt install -y nodejs

# 2. Ambil kode
git clone https://github.com/Lerr07/masivastore.git /opt/masivastore
cp -a /opt/masivastore/panel /opt/mc-dash-next
cp -a /opt/masivastore/portal /opt/mc-portal

# 3. Kembalikan env + data dari backup
cp /path/backup/mc-dash-next.env /etc/mc-dash-next.env
cp /path/backup/panel.db /opt/mc-dash-next/data/panel.db
cp /path/backup/mc-portal.env /etc/mc-portal.env   # opsional

# 4. Build
for d in /opt/mc-dash-next /opt/mc-portal; do
  cd $d && npm ci --omit=dev=false && npm run build
done

# 5. Service
# salin unit dari panel/deploy/ dan portal (systemd), lalu:
systemctl daemon-reload && systemctl enable --now mc-dash-next mc-portal
```

Nginx: `panel.masivastore.my.id` → `127.0.0.1:8081`, `masivastore.my.id` → `127.0.0.1:8082`.

## Catatan build

- `NEXT_PUBLIC_*` dibakar saat build → setelah ganti env, **wajib** `npm run build` ulang, bukan cuma restart.
- VPS 1 vCPU / 2 GB: build panel ~65–330 detik, portal ~3–4 menit. Jalankan di background (`setsid nohup ... > build.log 2>&1 &`) lalu pantau log; jangan tunggu di satu sesi SSH.
- Setelah build, **restart service** — kalau tidak, chunk CSS bisa 500 karena hash build lama masih dipegang proses lama.

## Struktur panel

```
panel/
  app/            route Next.js (App Router): login, dashboard, api/auth/*
  components/     Sidebar, ConsolePanel, form, tabel
  lib/            auth, db (SQLite), provisioning, supabase bridge
  agent/          kode agen per-server (dipasang ke tiap VM Minecraft)
  deploy/         unit systemd & skrip deploy
  public/brand/   logo MasivaStore (logo-192.png, logo-560.webp)
  middleware.ts   proteksi route + allowlist /brand
```

## Struktur portal

```
portal/
  app/            page.jsx (beranda), paket, cara-order, faq
  components/     Header, Plans, OrderForm, FAQ, Footer
  lib/config.js   SATU sumber data: brand, paket & harga, sosial, footer
  public/brand/   logo
```

Ubah harga/paket cukup di `portal/lib/config.js`.
