# Cutover: dari panel Python ke panel Next.js

Prosedur ini **tidak dijalankan otomatis**. Semua langkah bisa dibalik (lihat Rollback),
dan `agent.py` tidak pernah disentuh.

## Prasyarat di mesin panel

| Kebutuhan | Cek | Kenapa |
|---|---|---|
| Node ≥ 22 | `node -v` | `node:sqlite` butuh Node ≥ 22 (stabil di 24) |
| `sshpass` | `which sshpass` | hanya untuk "Pasang agent lewat SSH" |
| Port 8080 bebas | `ss -ltnp \| grep 8080` | panel lama masih memakainya sampai langkah 6 |

```bash
apt-get install -y nodejs sshpass    # sesuaikan dengan distro
```

## 1. Backup dulu (wajib)

```bash
cd /opt
tar czf ~/mc-dash-backup-$(date +%F).tgz mc-dash/
```

`mc-dash/` berisi `servers.json` + `hosts.json` — itu satu-satunya sumber token agent.

## 2. Pasang panel baru di folder terpisah

```bash
cd /opt
# salin folder mc-dash-next ke sini, lalu:
cd mc-dash-next
npm ci
npm run build
```

Buat user panel dan folder data:

```bash
useradd -r -s /usr/sbin/nologin mcpanel || true
mkdir -p /opt/mc-dash-next/data
chown -R mcpanel:mcpanel /opt/mc-dash-next/data
cp deploy/mc-dash.env.example /etc/mc-dash-next.env
```

## 3. Uji berdampingan (panel lama tetap jalan)

```bash
sudo -u mcpanel env MC_DATA_DIR=/opt/mc-dash-next/data \
  MC_LEGACY_DIR=/opt/mc-dash \
  /usr/bin/node /opt/mc-dash-next/node_modules/next/dist/bin/next start -p 3100
```

Buka `http://<ip>:3100`. Yang harus benar:

- daftar server muncul (di-seed dari `servers.json` saat start pertama),
- `data/mc-dash.db` terbentuk,
- dashboard menampilkan status live, halaman detail bisa dibuka,
- `GET /api/servers` **tidak** memuat field `token`.

Kalau semua benar, hentikan proses uji (Ctrl-C). Jangan lanjut kalau ada yang merah.

## 4. Pasang unit systemd

```bash
cp deploy/mc-dash-next.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now mc-dash-next
systemctl status mc-dash-next
```

Unit ini masih di port 8080 — jadi **hentikan panel lama dulu** sebelum start:

```bash
systemctl stop mc-dash      # nama unit panel lama; cek dengan: systemctl list-units | grep -i dash
```

Atau ubah sementara `-p 3100` di unit untuk uji lebih lama.

## 5. Verifikasi setelah pindah

```bash
curl -s localhost:8080/api/servers | head -c 300
curl -s localhost:8080/api/audit
```

Yang harus terlihat: server lama lengkap, `token` tidak muncul, dan tabel audit berisi
entri `server.add` / `server.remove` bila ada perubahan.

Uji satu aksi tulis yang aman: tambah lalu hapus agent yang sama (ditolak sebagai duplikat),
atau buka tab **Pengaturan** dan pastikan chip "belum disimpan" muncul lalu hilang setelah
"Muat ulang" — tanpa menekan Simpan.

## 6. Matikan panel lama

```bash
systemctl disable --now mc-dash
```

Setelah yakin panel baru stabil minimal sehari, baru hapus:

```bash
rm /opt/mc-dash/manager.py /opt/mc-dash/index.html /opt/mc-dash/dashboard.py
mv /opt/mc-dash/agent.py /opt/mc-dash-next/agent/agent.py
```

Lalu ubah `/etc/mc-dash-next.env`:

```
MC_AGENT_SOURCE=/opt/mc-dash-next/agent/agent.py
```

dan `systemctl restart mc-dash-next`. Mulai titik ini `agent.py` hanya punya satu salinan,
dan `servers.json` tidak lagi dipakai (beku sebagai arsip — simpan sampai kamu yakin).

## Rollback

Panel lama tidak diubah sama sekali, jadi rollback = nyalakan lagi:

```bash
systemctl stop mc-dash-next
systemctl enable --now mc-dash
```

Data tidak bertabrakan: panel lama memakai `servers.json`, panel baru memakai
`data/mc-dash.db`. **Tapi** perubahan yang kamu buat di panel baru setelah cutover tidak
otomatis kembali ke `servers.json`. Kalau perlu, salin manual dari DB:

```bash
sqlite3 /opt/mc-dash-next/data/mc-dash.db \
  "SELECT id,name,url,host,token,tags FROM servers;" 
```

## Yang berubah secara perilaku (bukan bug)

| Hal | Panel lama | Panel baru |
|---|---|---|
| Token agent | ikut terkirim di `GET /api/servers` | tidak pernah keluar ke browser |
| Dua tab menulis bersamaan | lost update (JSON tanpa lock) | transaksi SQLite |
| Provisioning | request blocking sampai 30 menit | job di DB, progres bisa dibaca dari tab mana pun |
| Aksi destruktif | tanpa jejak | tabel `audit` |
| Tab aktif di detail | variabel global | URL `?tab=` (back/forward bekerja) |
| Avatar pemain | `mc-heads.net` (butuh internet) | inisial lokal, jalan offline |

## Catatan operasional

- **Backup panel = copy `data/`.** Satu folder, tidak ada dependensi lain.
- **Job menggantung** (proses mati di tengah provisioning) ditandai `failed` otomatis
  setelah 30 menit saat status dibaca.
- **`sshpass` wajib ada** kalau kamu memakai "Pasang agent lewat SSH"; tanpa itu,
  agent yang sudah jalan tetap bisa didaftarkan manual lewat URL + token.
- Panel tidak menyimpan password SSH: hanya dipakai sekali saat pemanggilan.
