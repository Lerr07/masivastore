#!/usr/bin/env bash
# Pasang MasivaStore (panel + portal) di mesin Linux baru dari repo ini.
#
#   sudo ./panel/deploy/install.sh              # pasang / perbarui
#   sudo ./panel/deploy/install.sh --no-build   # hanya salin berkas & unit
#
# Sifatnya idempoten: menjalankan ulang memperbarui kode, unit, helper, dan
# sudoers, tapi TIDAK pernah menimpa /etc/mc-dash-next.env, /etc/mc-portal.env,
# maupun data/mc-dash.db yang sudah ada.
#
# Prasyarat: Debian/Ubuntu, root, Node >= 22 di /opt/node atau di PATH.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PANEL_DIR=/opt/mc-dash-next
PORTAL_DIR=/opt/mc-portal
DEPLOY="$PANEL_DIR/deploy"
BUILD=1
[ "${1:-}" = "--no-build" ] && BUILD=0

say()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mxx  %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "jalankan sebagai root (sudo $0)"

# ---------------------------------------------------------------- prasyarat
say "Memeriksa prasyarat"

NODE_BIN=""
for c in /opt/node/bin/node "$(command -v node || true)"; do
  [ -n "$c" ] && [ -x "$c" ] || continue
  major=$("$c" -v | sed 's/^v\([0-9]*\).*/\1/')
  if [ "${major:-0}" -ge 22 ]; then NODE_BIN="$c"; break; fi
done
[ -n "$NODE_BIN" ] || die "butuh Node >= 22 (node:sqlite). Pasang: https://nodejs.org atau /opt/node"
NODE_DIR="$(dirname "$NODE_BIN")"
NPM_BIN="$NODE_DIR/npm"
[ -x "$NPM_BIN" ] || NPM_BIN="$(command -v npm || true)"
[ -n "$NPM_BIN" ] || die "npm tidak ditemukan di sebelah $NODE_BIN"
echo "node : $NODE_BIN ($("$NODE_BIN" -v))"
echo "npm  : $NPM_BIN"

command -v nginx >/dev/null || die "nginx belum terpasang: apt-get install -y nginx"
command -v python3 >/dev/null || die "python3 dibutuhkan helper deploy"

# Paket opsional: tanpa ini panel tetap hidup, tapi backup node remote dan
# migrasi volume gagal. Dilaporkan, bukan dihentikan.
for pkg in sshfs rsync tar; do
  command -v "$pkg" >/dev/null || warn "$pkg tidak ada — fitur terkait akan gagal (apt-get install -y $pkg)"
done

# ------------------------------------------------------------------- user
say "Menyiapkan user sistem"
for u in mcpanel mcportal pterodactyl; do
  if ! id "$u" >/dev/null 2>&1; then
    useradd -r -s /usr/sbin/nologin "$u"
    echo "dibuat: $u"
  else
    echo "ada   : $u"
  fi
done

# --------------------------------------------------------------- kode
say "Menyalin kode dari $REPO"
# rsync --delete: kode di /opt harus mencerminkan repo, bukan menumpuk berkas
# lama. Yang dikecualikan hanya data runtime dan dependensi.
sync_tree() {
  local src="$1" dst="$2"
  mkdir -p "$dst"
  rsync -a --delete \
    --exclude 'node_modules/' --exclude '.next/' --exclude 'data/' \
    --exclude '.env' --exclude '.env.local' --exclude '.env.production' \
    --exclude '*.bak-*' --exclude '*.bak.*' --exclude '.bak/' \
    --exclude '*.tsbuildinfo' \
    "$src"/ "$dst"/
}
sync_tree "$REPO/panel"  "$PANEL_DIR"
sync_tree "$REPO/portal" "$PORTAL_DIR"
echo "panel : $PANEL_DIR"
echo "portal: $PORTAL_DIR"

# ------------------------------------------------------------------ env
say "Menyiapkan berkas environment"
if [ ! -f /etc/mc-dash-next.env ]; then
  install -m 640 -o root -g mcpanel "$DEPLOY/mc-dash.env.example" /etc/mc-dash-next.env
  echo "dibuat : /etc/mc-dash-next.env (dari contoh — SESUAIKAN)"
else
  echo "dibiarkan: /etc/mc-dash-next.env"
fi
if [ ! -f /etc/mc-portal.env ]; then
  cat > /etc/mc-portal.env <<'EOF'
# Portal toko. NEXT_PUBLIC_* dibakar saat build — ubah lalu build ulang.
NEXT_PUBLIC_SITE_URL=https://masivastore.my.id
# NEXT_PUBLIC_WA=62XXXXXXXXXX
EOF
  chown root:mcportal /etc/mc-portal.env
  chmod 640 /etc/mc-portal.env
  echo "dibuat : /etc/mc-portal.env"
else
  echo "dibiarkan: /etc/mc-portal.env"
fi

# ------------------------------------------------------- helper root
say "Memasang helper root"
install -m 755 -o root -g root "$DEPLOY/pterodactyl-volume"   /usr/local/bin/pterodactyl-volume
install -m 755 -o root -g root "$DEPLOY/wings-volume-mount"   /usr/local/bin/wings-volume-mount
install -m 755 -o root -g root "$DEPLOY/wings-nginx-sync"     /usr/local/bin/wings-nginx-sync
install -m 755 -o root -g root "$DEPLOY/wings-mount-watchdog" /usr/local/bin/wings-mount-watchdog

# Sudoers: HANYA tiga helper itu, tanpa wildcard.
install -m 440 -o root -g root "$DEPLOY/sudoers-mcpanel-nodes" /etc/sudoers.d/mcpanel-nodes
visudo -c -f /etc/sudoers.d/mcpanel-nodes >/dev/null || die "sintaks sudoers salah"
echo "sudoers OK"

# Snippet nginx: harus ada walau kosong, karena vhost meng-include-nya.
install -m 644 -o root -g root /dev/null /etc/nginx/snippets/wings-nodes.conf
printf '# dibuat otomatis oleh panel MasivaStore — jangan diedit manual\n' > /etc/nginx/snippets/wings-nodes.conf

# ----------------------------------------------------------------- data
say "Menyiapkan folder data"
mkdir -p "$PANEL_DIR/data" /var/backups/pterodactyl /mnt
chown -R mcpanel:pterodactyl "$PANEL_DIR/data"
chmod 2775 "$PANEL_DIR/data"
[ -d /var/lib/pterodactyl/volumes ] || mkdir -p /var/lib/pterodactyl/volumes

# ---------------------------------------------------------------- build
if [ "$BUILD" = 1 ]; then
  say "Memasang dependensi & build (di 1 vCPU ini bisa 3–8 menit per app)"
  for d in "$PANEL_DIR" "$PORTAL_DIR"; do
    echo "--- $d"
    ( cd "$d" \
      && "$NPM_BIN" ci --include=dev --no-audit --no-fund \
      && "$NPM_BIN" run build ) || die "build gagal di $d (lihat keluaran di atas)"
  done
  chown -R mcpanel:mcpanel "$PANEL_DIR/.next" 2>/dev/null || true
  chown -R mcportal:mcportal "$PORTAL_DIR/.next" 2>/dev/null || true
else
  warn "--no-build: .next tidak dibuat. Panel/portal akan gagal start sampai build dijalankan."
fi

# -------------------------------------------------------------- systemd
say "Memasang unit systemd"
install -m 644 -o root -g root "$DEPLOY/mc-dash-next.service" /etc/systemd/system/mc-dash-next.service
install -m 644 -o root -g root "$DEPLOY/mc-portal.service"    /etc/systemd/system/mc-portal.service
install -m 644 -o root -g root "$DEPLOY/wings-mount-watchdog.service" /etc/systemd/system/wings-mount-watchdog.service
install -m 644 -o root -g root "$DEPLOY/wings-mount-watchdog.timer"   /etc/systemd/system/wings-mount-watchdog.timer
systemctl daemon-reload
systemctl enable mc-dash-next mc-portal wings-mount-watchdog.timer
systemctl restart mc-dash-next mc-portal
systemctl start wings-mount-watchdog.timer
echo "unit OK"

# ---------------------------------------------------------------- nginx
say "Memasang vhost nginx"
install -m 644 -o root -g root "$DEPLOY/security-headers.conf" /etc/nginx/conf.d/security-headers.conf
install -m 644 -o root -g root "$DEPLOY/nginx-masivastore.conf" /etc/nginx/sites-available/masivastore.conf
ln -sf /etc/nginx/sites-available/masivastore.conf /etc/nginx/sites-enabled/masivastore.conf
rm -f /etc/nginx/sites-enabled/default

if nginx -t 2>/dev/null; then
  systemctl reload nginx
  echo "nginx OK"
else
  warn "nginx -t gagal — vhost dipasang tapi TIDAK di-reload."
  warn "Penyebab tersering: sertifikat /etc/letsencrypt/live/masivastore.my.id belum ada."
  warn "Perbaiki dengan: certbot --nginx -d masivastore.my.id -d www.masivastore.my.id -d panel.masivastore.my.id"
fi

# ---------------------------------------------------------------- health
say "Memeriksa hasil"
sleep 4
for pair in "panel:8081" "portal:8082"; do
  name="${pair%%:*}"; port="${pair##*:}"
  if curl -sf -m 8 -o /dev/null "http://127.0.0.1:$port/"; then
    echo "$name  : OK  (http://127.0.0.1:$port)"
  else
    warn "$name  : TIDAK menjawab di :$port — cek: journalctl -u mc-dash-next -n 50"
  fi
done

cat <<'EOF'

Selesai. Langkah manual yang tersisa:

  1. Sunting /etc/mc-dash-next.env, lalu `npm run build` ulang di /opt/mc-dash-next
     kalau ada NEXT_PUBLIC_* yang berubah (nilai itu dibakar saat build).
  2. Pulihkan data dari backup mesin lama:
       cp panel.db /opt/mc-dash-next/data/mc-dash.db
       chown mcpanel:pterodactyl /opt/mc-dash-next/data/mc-dash.db
  3. Sertifikat TLS: certbot --nginx -d masivastore.my.id -d www.masivastore.my.id \
       -d panel.masivastore.my.id
  4. Timer billing: pasang /etc/cron.d/mc-billing (lihat deploy/cron-mc-billing)
     dengan token di /etc/mc-billing-token (openssl rand -hex 32).
EOF
