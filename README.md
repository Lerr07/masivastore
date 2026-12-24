# MasivaStore

Dua aplikasi Next.js yang menjalankan MasivaStore:

| Folder | Aplikasi | Domain | Port lokal | systemd |
|---|---|---|---|---|
| `panel/` | Panel klien server Minecraft (login, dashboard, console, file, backup, billing) | `panel.masivastore.my.id` | 8081 | `mc-dash-next` |
| `portal/` | Situs toko: beranda, paket, cara order, FAQ | `masivastore.my.id` | 8082 | `mc-portal` |

Repo ini adalah **kode sumber lengkap** dari VPS produksi `173.212.202.60`, termasuk
skrip root, unit systemd, dan vhost nginx yang dulu hanya hidup di mesin itu.
Tujuan: `git clone` di mesin baru, lalu panel dan portal berjalan tanpa menebak apa pun.

## Pasang di mesin baru

Repo ini **private**. Mesin baru butuh kredensial GitHub dulu, pilih salah satu:

```bash
# A. lewat gh (paling singkat, sekali jalan)
gh auth login                                   # login sebagai Lerr07
gh repo clone Lerr07/masivastore /opt/masivastore

# B. HTTPS + personal access token (scope `repo`)
git clone https://<token>@github.com/Lerr07/masivastore.git /opt/masivastore

# C. SSH key (tambahkan public key ke akun GitHub lebih dulu)
git clone git@github.com:Lerr07/masivastore.git /opt/masivastore
```

Lalu:

```bash
cd /opt/masivastore
sudo ./panel/deploy/install.sh
```

Prasyarat: Debian/Ubuntu, root, Node >= 22 (`node:sqlite`), nginx.

`install.sh` idempoten dan melakukan semuanya: membuat user sistem
(`mcpanel`, `mcportal`, `pterodactyl`), menyalin kode ke `/opt/mc-dash-next` dan
`/opt/mc-portal`, memasang helper root + sudoers, menyiapkan `/etc/*.env` dari
contoh, `npm ci && npm run build`, memasang unit systemd dan vhost nginx, lalu
memeriksa kedua aplikasi menjawab di port-nya.

Jalankan ulang kapan saja untuk memperbarui kode. Env, database, dan mount tidak
pernah ditimpa.

> **Wajib setelah clone pertama:** sertifikat TLS tidak ikut repo (private key tidak
> boleh masuk git). Jalankan
> `certbot --nginx -d masivastore.my.id -d www.masivastore.my.id -d panel.masivastore.my.id`
> lalu `systemctl reload nginx`.

## Yang TIDAK ada di repo

Sengaja dikecualikan (lihat `.gitignore`):

- `.env`, `.env.local`, `.env.production` — kunci Supabase dan token. Contoh
  lengkap tiap variabel ada di `panel/deploy/mc-dash.env.example` dan
  `portal/.env.example`.
- `panel/data/` — database SQLite panel (`mc-dash.db`): user, sesi, audit, job,
  registry Wings, arsip backup. **Backup berkas ini terpisah dari git.**
- `node_modules/`, `.next/` — hasil build, dibuat ulang oleh `install.sh`.
- `/etc/letsencrypt/` — sertifikat TLS.

Artinya: **kode pulih total, data user tidak.** Simpan salinan `data/mc-dash.db`
dan isi `/etc/*.env` di tempat lain:

```bash
scp root@173.212.202.60:/opt/mc-dash-next/data/mc-dash.db  ~/backup/
scp root@173.212.202.60:/etc/mc-dash-next.env              ~/backup/
```

## Peta deploy

Semua berkas yang dibutuhkan mesin baru ada di `panel/deploy/`:

| Berkas | Tujuan di sistem | Kenapa ada di repo |
|---|---|---|
| `install.sh` | dijalankan sebagai root | pemasangan satu perintah, idempoten |
| `mc-dash-next.service` | `/etc/systemd/system/` | unit panel (port 8081, user `mcpanel`) |
| `mc-portal.service` | `/etc/systemd/system/` | unit portal (port 8082, user `mcportal`) |
| `mc-dash.env.example` | `/etc/mc-dash-next.env` | daftar lengkap env panel |
| `nginx-masivastore.conf` | `/etc/nginx/sites-available/` | dua vhost + `/wings/` + redirect 80 ke 443 |
| `security-headers.conf` | `/etc/nginx/conf.d/` | HSTS, CSP, X-Frame-Options |
| `sudoers-mcpanel-nodes` | `/etc/sudoers.d/` | izin NOPASSWD untuk tiga helper root |
| `pterodactyl-volume` | `/usr/local/bin/` | backup/restore/migrasi volume (butuh root) |
| `wings-volume-mount` | `/usr/local/bin/` | mount sshfs volume node remote |
| `wings-nginx-sync` | `/usr/local/bin/` | render snippet nginx per node |
| `wings-mount-watchdog` + `.service`/`.timer` | `/usr/local/bin/` + systemd | remount otomatis saat sshfs putus |
| `cron-mc-billing` | `/etc/cron.d/` | perpanjangan langganan harian |
| `CUTOVER.md` | - | riwayat migrasi panel Python ke Next.js |

### Kenapa ada helper root

Panel berjalan sebagai `mcpanel`, bukan root. Operasi yang menyentuh
`/var/lib/pterodactyl/volumes`, `/var/backups/pterodactyl`, sshfs, dan reload nginx
dipindahkan ke skrip di `/usr/local/bin` yang dipanggil lewat `sudo -n`
(lihat `lib/volume.ts`, `lib/node-sync.ts`, `lib/migrate.ts`).
Karena itu `mc-dash-next.service` memasang `NoNewPrivileges=false` - kalau
dinyalakan, `sudo` gagal dan tombol Backup/Pulihkan berhenti bekerja tanpa pesan
yang jelas di UI.

## Catatan build

- `NEXT_PUBLIC_*` **dibakar saat build**, jadi setelah env berubah jalankan
  `npm run build` ulang, bukan cuma restart.
- VPS 1 vCPU / 2 GB: build panel sekitar 65-330 detik, portal sekitar 3-4 menit.
  Jalankan terpisah (`setsid nohup npm run build >build.log 2>&1 &`) lalu pantau
  log; jangan menunggu di satu sesi SSH.
- Setelah build, **restart service**. Kalau tidak, chunk CSS bisa 500 karena hash
  build lama masih dipegang proses lama.

## Struktur panel

```
panel/
  app/            route Next.js (App Router): login, dashboard, api/auth/*, api/wings/*
  components/     shell, ui, dan panel per fitur (console, file, backup, billing)
  lib/            auth, db (SQLite), provisioning, billing, geyser, volume, migrate
  agent/          agen per-server (Python stdlib) yang dipasang ke tiap VM Minecraft
  deploy/         unit systemd, helper root, sudoers, vhost nginx, installer
  middleware.ts   proteksi route + allowlist /brand
```

## Struktur portal

```
portal/
  app/            page.jsx (beranda), paket, cara-order, faq, kontak, panduan
  components/     Header, Plans, OrderForm, FAQ, Footer, HeroConsole
  lib/config.js   SATU sumber data: brand, paket & harga, sosial, footer
  public/         logo, font, gambar hero
```

Ubah harga/paket cukup di `portal/lib/config.js`.

## Konvensi repo

- `.gitattributes` memaksa LF untuk `.sh`, `.py`, `.service`, dan `.conf`. Tanpa itu
  skrip di `deploy/` bisa ter-commit CRLF dan gagal di Linux dengan
  `bad interpreter: /usr/bin/env bash^M`.
- Jangan commit `.env` berisi nilai asli, private key TLS, atau `panel/data/`.
