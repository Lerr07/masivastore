---
name: MC Manager
description: Panel operasi untuk semua server Minecraft di rumah — status, pemain, TPS, backup, agent per mesin.
colors:
  cool-paper: "#f1f4f9"
  plate-white: "#ffffff"
  sunken-plate: "#f7f9fc"
  hairline-mist: "#e2e8f1"
  hairline-steel: "#cbd5e3"
  ink-slate: "#12171f"
  secondary-slate: "#39434f"
  muted-blue-grey: "#5d6a7c"
  signal-leaf: "#4f7a35"
  leaf-wash: "#f2f7ee"
  alive-green: "#0f7d57"
  alive-wash: "#e6f5ee"
  caution-amber: "#8a5f0b"
  caution-wash: "#fbf1de"
  fault-red: "#b8342d"
  fault-wash: "#fceceb"
  night-paper: "#090d12"
  night-plate: "#131a24"
  night-sunken: "#1a2230"
  night-hairline: "#2b3546"
  night-hairline-steel: "#3d4a5d"
  night-ink: "#e9eff8"
  night-secondary: "#c8d3e0"
  night-muted: "#9dafc2"
  night-accent: "#a8dd8b"
  night-leaf-wash: "#182b1c"
  night-alive: "#3ddc9b"
  night-caution: "#dfb268"
  night-fault: "#ff8079"
  console-void: "#0b1017"
  console-bar: "#0e151d"
  console-ink: "#a9b9c9"
  console-line: "#22303f"
  console-text: "#dbe7f2"
  console-title: "#cfdceb"
  console-dim: "#6f8398"
  console-faint: "#7d93aa"
  console-meta: "#93a9c4"
  console-error: "#ff9a92"
  console-warn: "#ecc27c"
  console-info: "#93a9c4"
  console-good: "#6ddba6"
  shadow-soft: "rgba(16, 26, 45, 0.18)"
  meter-tick: "rgba(0, 0, 0, 0.22)"
typography:
  display:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "21px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  metric:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "13.5px"
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  cell:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "ui-sans-serif, system-ui, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "11.5px"
    fontWeight: 600
    lineHeight: 1.4
  mono:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "11.5px"
    fontWeight: 400
    lineHeight: 1.62
  micro:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "10.5px"
    fontWeight: 400
    lineHeight: 1.4
  figure:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "4px"
  md: "6px"
  pill: "99px"
  code: "5px"
  tick: "1px"
  meter: "2px"
  mark: "3px"
  thumb: "9px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  xxl: "26px"
components:
  button-default:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.sm}"
    padding: "6px 11px"
    typography: "{typography.label}"
  button-default-hover:
    backgroundColor: "{colors.sunken-plate}"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.sm}"
    padding: "6px 11px"
  button-primary:
    backgroundColor: "{colors.signal-indigo}"
    textColor: "{colors.plate-white}"
    rounded: "{rounded.sm}"
    padding: "6px 11px"
  button-destructive:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.fault-red}"
    rounded: "{rounded.sm}"
    padding: "6px 11px"
  input:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
    height: "34px"
  chip:
    backgroundColor: "{colors.sunken-plate}"
    textColor: "{colors.secondary-slate}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  chip-ok:
    backgroundColor: "{colors.alive-wash}"
    textColor: "{colors.alive-green}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  chip-bad:
    backgroundColor: "{colors.fault-wash}"
    textColor: "{colors.fault-red}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  panel:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  table-header-cell:
    backgroundColor: "{colors.sunken-plate}"
    textColor: "{colors.muted-blue-grey}"
    typography: "{typography.label}"
    padding: "8px 16px"
  table-cell:
    backgroundColor: "{colors.plate-white}"
    textColor: "{colors.ink-slate}"
    typography: "{typography.cell}"
    padding: "10px 16px"
---

# Design System: MC Manager

## Overview

**Creative North Star: "The Instrument Panel"**

Panel ini adalah papan instrumen, bukan presentasi. Setiap permukaan menjawab satu pertanyaan
operator — *apakah semuanya baik-baik saja?* — dan tidak menambahkan apa pun di atas jawaban itu.
Tidak ada gradien, tidak ada blur, tidak ada glass: dunia glass/gradient sebelumnya sudah
dipensiunkan karena terbaca sebagai dekorasi di atas data. Yang tersisa adalah lapisan datar,
garis rambut 1px, satu aksen, dan tabel sungguhan yang memuat angka.

Kepadatan tinggi tapi tenang. Ruang dihabiskan untuk baris data, bukan untuk bingkai; kartu tidak
pernah menjadi struktur halaman — tabel yang memegang data, panel hanya membungkusnya. Angka hidup
(diperbarui tiap detik) tetap di tempatnya karena lebar kolomnya dipatok, sehingga mata bisa
membaca perubahan tanpa tabelnya bergoyang.

Karakter permukaannya: netral dingin yang menyerupai kertas teknis, satu indigo untuk aksi dan
seleksi, dan warna semantik yang hanya dipakai untuk menyatakan keadaan — selalu berpasangan dengan
kata (`hidup`, `berhenti`, `tak terjangkau`), tidak pernah warna sendirian. Malam hari operator
memakai tema gelap yang setara, bukan versi "dimmed": token yang sama, nilai yang ditukar.

**Key Characteristics:**
- Satu aksen (indigo) untuk aksi/seleksi; hijau/amber/merah khusus keadaan.
- Garis rambut 1px sebagai satu-satunya pemisah; elevasi hanya untuk overlay.
- Tabel `table-layout: fixed` dengan lebar kolom eksplisit — angka live tidak boleh menggeser kolom.
- Skala tipe px tetap (rasio ~1.2), numerik tabular di sel data.
- Tema terang dan gelap adalah dua set nilai untuk token yang sama.
- Gerak ≤180ms, hanya untuk umpan balik state.

## Colors

Palet netral dingin (biru-keabuan) dengan satu indigo sebagai satu-satunya warna aksi; warna
semantik dipakai hemat dan selalu disertai kata. Token tinggal di `app/globals.css` (`:root` /
`body.dark`).

Baru (2026-12-07): dunia visual disebut "Rak" — papan instrumen rak server, bukan template admin. Karakter utamanya: sudut kecil (6px panel / 4px kontrol), angka hidup mono tabular, meter RAM bersegmen, kepala tabel mono KAPITAL, judul panel dengan kotak indeks aksen, nav aktif dengan tick kiri, dan ledger audit di dashboard. Aksen bergeser dari indigo ke hijau daun sesuai rebrand MasivaStore; token `--accent` adalah sumber kebenaran, bukan nama warna lama di dokumen ini.

### Primary
- **Signal Indigo** (`{colors.signal-indigo}`): tombol primer, tautan, seleksi, focus ring, isi
  meter. Di tema gelap teks aksen menjadi **Night Accent** (`{colors.night-accent}`) — 11.1:1 di
  atas panel gelap; nilai terangnya hanya 3.47:1 dan gagal AA. `--accent-btn` sengaja dipisah dari
  `--accent` agar tombol primer (putih di atas indigo, 5.04:1) tidak ikut berubah.
- **Indigo Wash** (`{colors.indigo-wash}`): latar nav aktif, focus ring 3px, seleksi teks, kartu
  wizard terpilih. Versi gelap: `{colors.night-indigo-wash}` — harus **gelap**; wash terang dipakai
  ulang di tema gelap membuat teks `--ink` di atasnya 1.06:1, tidak terbaca.

### Neutral
- **Cool Paper** (`{colors.cool-paper}`): latar halaman. Gelap: **Night Paper**
  (`{colors.night-paper}`).
- **Plate White** (`{colors.plate-white}`): permukaan panel, sel tabel, tombol default. Gelap:
  **Night Plate** (`{colors.night-plate}`).
- **Sunken Plate** (`{colors.sunken-plate}`): header tabel, hover baris, chip netral. Gelap:
  `{colors.night-sunken}`.
- **Hairline Mist** (`{colors.hairline-mist}`): semua border 1px dan garis pemisah. **Hairline
  Steel** (`{colors.hairline-steel}`): border kontrol (tombol, input) yang harus sedikit lebih
  tegas. Gelap: `{colors.night-hairline}` / `{colors.night-hairline-steel}`.
- **Ink Slate** (`{colors.ink-slate}`): teks utama. **Secondary Slate**
  (`{colors.secondary-slate}`): label nav, teks sekunder. **Muted Blue-Grey**
  (`{colors.muted-blue-grey}`): caption, label kolom, nilai sekunder. Gelap: `{colors.night-ink}` /
  `{colors.night-secondary}` / `{colors.night-muted}`.

### Tertiary (semantik, bukan aksen)
- **Alive Green** (`{colors.alive-green}`) di atas **Alive Wash** (`{colors.alive-wash}`): server
  hidup, TPS sehat, aksi berhasil.
- **Caution Amber** (`{colors.caution-amber}`) / `{colors.caution-wash}`: TPS rendah, peringatan
  yang tidak memblokir.
- **Fault Red** (`{colors.fault-red}`) di atas **Fault Wash** (`{colors.fault-wash}`): agent tak
  terjangkau, tombol hapus, banner galat, toast gagal.

### Console (gelap di kedua tema)
- **Console Void** (`{colors.console-void}`) untuk badan log, **Console Bar**
  (`{colors.console-bar}`) untuk bar judul dan baris perintah, **Console Ink**
  (`{colors.console-ink}`) untuk teks log. Terminal adalah satu-satunya permukaan yang tidak
  mengikuti tema: log Minecraft dibaca di latar gelap.

### Named Rules
**The One Accent Rule.** Hanya satu warna aksi di seluruh panel. Kalau sebuah elemen butuh
perhatian lebih, pakai posisi, bobot, atau ukuran — bukan warna baru.

**The Word-Paired Status Rule.** Warna status tidak pernah sendirian: setiap titik hijau/amber/merah
selalu berdampingan dengan kata keadaannya. Buta warna bukan kasus tepi di panel ini. Di tempat yang
tidak cukup lebar untuk kata (daftar server di sidebar), kata itu ada sebagai `.sr-only` — titik
`aria-hidden`, teksnya tetap dibaca pembaca layar.

## Typography

**Display Font:** ui-sans-serif, system-ui, "Segoe UI Variable Text", Segoe UI, Roboto (sans-serif)
**Body Font:** sama — satu keluarga untuk seluruh UI
**Label/Mono Font:** ui-monospace, "Cascadia Mono", Consolas (monospace)

**Character:** Satu keluarga sans sistem, tanpa font kustom dan tanpa unduhan jaringan: panel harus
buka instan di LAN yang mungkin tanpa internet. Karakternya datang dari bobot dan kepadatan, bukan
dari hurufnya — judul 650 dengan tracking negatif tipis, sel data 13px, label 11.5px. Skala px tetap
dengan rasio ~1.2: 11.5 / 12.5 / 13 / 13.5 / 14 / 18 / 21 / 26. Monospace hanya untuk nilai mesin (alamat,
nama berkas, keluaran konsol) — tidak pernah sebagai kostum "teknis".

Setiap langkah punya satu pekerjaan, dan tidak ada nilai di antaranya: 11.5 = Label (header kolom,
caption, label nav), 12.5 = teks sekunder padat (metadata baris, tombol, isi panel kecil), 13 = Cell dan
judul sub-grup, 13.5 = Title panel, 14 = Body/prosa, 18 = Metric, 21 = Display, 26 = Figure (nominal
uang di `/saldo` dan `/order` — satu-satunya angka yang lebih besar dari Metric karena ia satu-satunya
isi halaman itu, dan ia `tabular-nums` supaya digitnya tidak menari saat saldo berubah). Nilai 11px
dan 10.5px yang dulu tumbuh sebagai varian lokal sudah dihapus; yang tersisa hanya 11px untuk glyph
ikon/centang di dalam kotak (bukan teks yang dibaca sebagai kalimat).

### Hierarchy
- **Display** (650, 21px, 1.25, −0.02em): judul halaman di header (`Servers`, `Mods / Plugins`).
- **Metric** (650, 18px, 1.3, tabular): angka KPI di summary strip — satu-satunya angka besar.
- **Title** (650, 13.5px, −0.01em): judul panel (`Semua server`, `Backup terakhir`).
- **Body** (400, 14px, 1.55): teks paragraf, hint, isi panel.
- **Cell** (400, 13px): isi sel tabel; numerik rata kanan dengan `font-variant-numeric: tabular-nums`.
- **Label** (600, 11.5px): header kolom tabel, label KPI, caption metadata, label grup nav.
- **Mono** (400, 11.5px/1.62): alamat `192.168.1.61:25565`, nama jar, kunci `server.properties`,
  badan log konsol (12px).

Hanya satu peran yang memakai ukuran Body untuk prosa: `.hint` — satu paragraf penjelas di bawah
kontrol atau tabel (mis. aturan hapus server). Ia dipatok `max-width: 70ch`, `line-height: 1.6`, dan
`text-wrap: pretty`; sebelumnya ia mewarisi lebar panel penuh dan mencapai 103 karakter per baris,
di luar batas baca. Keterangan tidak boleh lebih kecil dari data yang dijelaskannya, jadi ukurannya
tidak diturunkan ke Label.

### Named Rules
**The Tabular Rule.** Setiap angka yang berubah (pemain, TPS, CPU, RAM, waktu) memakai
`tabular-nums` dan kolom yang lebarnya dipatok. Angka yang bergoyang lebar memaksa mata membaca
ulang baris.

**The No-Webfont Rule.** Tidak ada `@font-face`, tidak ada CDN font. Sistem sans + mono sudah cukup;
kecepatan muat di LAN adalah bagian dari desain.

**The Dark Compensation Rule.** Teks terang di atas panel gelap terbaca lebih tipis dan bergetar di
tepi huruf. Karena keluarga hurufnya tidak boleh berubah, kompensasinya hanya dua sumbu: tracking
`+0.006em` dan satu langkah leading (1.55 → 1.65) pada peran prosa dan label di `body.dark`. Bobot
tidak dinaikkan — menebalkan huruf justru menambah halo di latar gelap.

**The Balanced Heading Rule.** `.ph h1`, `.ph2 h2`, `.empty b`, `.set-group h3` memakai
`text-wrap: balance`; `.hint`, `.empty p`, `.login-note`, `.banner` memakai `text-wrap: pretty`.
Progresif: peramban yang mengabaikannya tetap memakai wrap bawaan.


## Layout

- Shell: sidebar tetap 236px (panel datar, border kanan 1px) + kolom konten `max-width` 1260px,
  padding `22px 26px 48px`. Setiap halaman memakai satu kolom konten tanpa pembungkus `.pad`
  tambahan: judul halaman, panel pertama, dan panel berikutnya semua mulai di x yang sama.
- IA dashboard: header halaman → summary strip → tabel server → dua panel (backup terakhir,
  mesin/agent).
- Tabel memuat data; kartu bukan struktur halaman.
- Detail: satu header halaman (header global disembunyikan di view ini), tab garis bawah, panel
  konsol; dua kolom `minmax(0,1fr) 306px` dengan kolom kanan sticky.
- Wizard: rail langkah 212px + konten langkah, progress bar tipis.
- Ritme spasi: 4 / 8 / 12 / 16 / 22 / 26px. Jarak antar panel 16px; padding panel `12px 16px`
  (header) dan `14px 16px` (isi); sel tabel `10px 16px`.
- Breakpoints: 1120px (kolom menumpuk), 860px (nav pindah ke tabbar bawah + FAB; bar atas hanya brand + toggle tema; tabel jadi kartu).
- 861-1179px: tabel (min-width 940px) bergulir di dalam panel; tepi kanan `.tw::after` yang memudar adalah isyarat gulirnya.

### Summary strip
Empat sel KPI berbagi sisa ruang; sparkline TPS mengambil porsi proporsional
(`repeat(4, minmax(0, 1fr)) minmax(150px, 0.85fr)`), bukan `auto` — `auto` runtuh ke min-content dan
menyisakan tren sebagai elemen terkecil di panel yang tugasnya menjawab "apakah baik-baik saja?".

Sparkline menyebut sumbernya sendiri: `TPS · 1m / 5m / 15m` selama menggambar rata-rata jendela
agent, dan `TPS · N polling terakhir` setelah browser punya dua sampel. Tidak pernah dua label
bersaing di sel yang sama.

### Tables
Tabel data memakai `table-layout: fixed` dengan lebar `colgroup` eksplisit. Ini bukan kosmetik:
dengan auto layout, nilai yang berubah tiap detik (`0/20` → `12/20`, `3.1%` → `12.4%`) menggeser
kolom di bawah mata pembaca. Kolom numerik sempit dan rata kanan; kolom nama mengambil sisa; kolom
aksi memeluk tombolnya (172px — cukup untuk `Detail` + `Hapus`; sel bertumpuk `overflow: hidden`
memotong tombol kedua menjadi `…`).

Lebar kolom diukur dari nilai nyata terpanjang, bukan rata-rata: kolom status memuat
`tak terjangkau` (kata status terpotong melanggar aturan warna+kata), kolom alamat memuat
`192.168.1.61:25565`. Antara 861–1120px tabel mempertahankan `min-width: 940px` dan bergulir di
dalam `.tw` daripada memampat sampai kata terpotong.

Di bawah 860px setiap baris menjadi kartu berlabel (`data-l` di setiap sel menjadi labelnya), jadi
tabel selebar 847px tidak perlu digeser di layar 360px. Aksi (`Detail` / `Hapus`) turun ke baris
bawah kartu dengan garis pemisah di atasnya.

## Elevation & Depth

Elevasi dideklarasikan sekali per elemen: panel memakai border 1px, tidak pernah border *plus*
bayangan. Bayangan hanya milik overlay — toast (`0 12px 32px rgba(16,26,45,.14)` di terang,
`0 14px 36px rgba(0,0,0,.5)` di gelap) dan kartu wizard terpilih
(`0 8px 22px rgba(63,86,214,.18)`). Kedalaman di dalam halaman datang dari tonal layering
(`--panel` di atas `--bg`, `--panel-2` di atas `--panel`), bukan dari drop shadow.

### Named Rules
**The Flat-By-Default Rule.** Permukaan datar saat diam. Bayangan adalah jawaban atas state
(overlay, pilihan), bukan hiasan permanen. Kalau sebuah panel butuh bayangan agar terlihat
"terangkat", yang salah adalah kontras tonalnya.

## Shapes

Sudut lembut, bukan bulat: panel dan kartu `12px` (`{rounded.md}`), kontrol (tombol, input, select,
nav item) `8px` (`{rounded.sm}`), pil (chip status, badge, meter) `99px`, kode inline `5px`. Garis
1px adalah bentuk, bukan hanya border: setiap pemisah adalah garis rambut `--line`, dan satu-satunya
garis tegas adalah border kontrol `--line-2`. Ikon SVG 16px dengan `stroke-width: 1.6` dan ujung
bulat, sama di seluruh panel (nav, banner, empty state). Meter RAM/TPS adalah pil 6px dengan isi
yang bertransisi 350ms.

## Components

### Buttons
- **Shape:** kotak lembut 8px, border 1px `--line-2`, padding `6px 11px`, teks 12.5px.
- **Default:** panel putih, teks ink; hover menaikkan latar ke `--panel-2` dan border ke `--mut`.
- **Primary (`.p`):** isi `--accent-btn` indigo, teks putih 600; hover `filter: brightness(1.1)`.
  Satu per layar — tombol yang benar-benar melanjutkan tugas (`Buat server`, `Simpan`).
- **Destructive (`.d`):** teks `--bad`, latar panel; hover memakai `--bad-soft` + border merah.
  Tidak pernah terisi penuh — aksi hapus harus tetap terbaca sebagai teks, bukan magnet.
- **Ghost (`.ghost`):** tanpa border, teks `--mut`; untuk aksi baris yang tenang (Unduh, Zip).
- **Disabled:** `opacity: .45`, kursor `not-allowed`; tidak ada state abu-abu baru.
- **Transition:** `background/border/color` 150ms.

### Chips
- **Style:** pil 11.5px, padding `2px 8px`, latar `--panel-2` + border `--line`; varian `.ok` /
  `.bad` memakai wash + teks semantik tanpa border; `.p` memakai wash aksen, bukan isi aksen penuh.
- **Status memakai kelas yang benar-benar ada.** Markup mengirim `chipok` / `chipbad` / `chipp` dan
  titik `doton` / `dotbad`; stylesheet mendefinisikan `.chip.ok` / `.dot.on`. Tanpa alias, setiap
  status tampil sebagai chip netral dan setiap titik sebagai abu-abu (diukur: `bg=rgb(247,249,252)`
  untuk chip "sedang jalan"). Alias ditulis satu baris bersama selektornya, bukan kelas kedua di
  markup — supaya satu keadaan tetap punya satu nama di CSS.
- **State:** dua pemakaian saja — menyatakan keadaan (hidup/berhenti/versi) di detail, dan memilih
  preset di wizard (`Survival World`, `Creative Hub`, `SMP Server`, `Mini Games`, `Modded World`);
  yang terpilih memakai aksen. Aksi tetap tombol, bukan chip.

### Cards / Containers
- **Corner:** 12px. **Background:** `--panel`; header panel `--panel-2` dengan border bawah.
- **Border:** 1px `--line` di semua sisi. **Shadow:** tidak ada (lihat Elevation & Depth).
- **Internal padding:** header `12px 16px`, isi `14px 16px`, sel tabel `10px 16px`.

### Inputs / Fields
- **Style:** latar `--panel`, border 1px `--line-2`, radius 8px, padding `7px 10px`, teks 13px.
- **Focus:** border jadi `--accent` + ring `0 0 0 3px var(--accent-soft)`.
- **Label di atas kontrol, satu kolom.** Di dalam `.node-form`, setiap `<label>` adalah flex kolom
  dengan `gap: 4px`, dan labelnya (`span.hint`) `display: block` tanpa margin. Label yang dibiarkan
  `inline` dengan `margin: 10px 0 2px` (bentuk lama) menaikkan kontrol 26px menimpa labelnya sendiri —
  diukur: label bottom 356, kontrol top 330. Kontrol selebar kolom grid-nya, bukan 320px tetap.
- **Dirty:** label field yang berubah menjadi warna aksen; header menampilkan
  "N perubahan belum disimpan" dan Save tetap disabled sampai ada perubahan.
- **Boolean** dirender sebagai select (bukan checkbox) agar bentuk baris seragam; enum memakai
  daftar opsi tetap.

### Tab strip
Satu strip bergaris bawah, bukan deretan tombol berbingkai: 12 tab berbentuk pil berbingkai terbaca
sebagai 12 aksi setara, padahal hanya satu yang boleh aktif. `button` transparan tanpa border,
`border-bottom: 2px transparent`, `padding: 6px 11px`, 12.5px/500 `--mut`; aktif
`border-bottom-color: --accent`, teks `--accent`, 600. `aria-selected` adalah satu-satunya penanda
keadaan — tanpa aturan untuk atribut itu keempat tab tampil identik (diukur: fw 400, bg putih,
border sama) walau satu sedang dipilih.

### Navigation
- Sidebar: grup berlabel (`Panel`, `Server`), item 13px `--ink-2`, hover `--panel-2`, aktif
  `--accent-soft` + teks aksen + 600. Ikon 16px stroke. Badge jumlah server: pil kecil berborder.
- Daftar server di sidebar: baris 12.5px dengan titik status; nama `ellipsis`.
- Footer sidebar: kartu pengguna (`Farrel · operator`) di atas garis pemisah, dan satu tombol ikon
  bulat 34px untuk tema — ikon bulan di terang, matahari di gelap; pilihan disimpan di
  `localStorage['mcm-dark']` dan dipasang sebelum paint supaya tidak berkedip.
- ≤860px sidebar menjadi bar atas horizontal yang bisa di-scroll; item aktif tetap ditandai warna.
- Navigasi utama di ponsel = tabbar bawah (Dashboard / Servers / Mods / Backup; aktif: warna accent + latar accent-soft); bar atas hanya brand + toggle tema.
- FAB kanan-bawah (54px, radius 18px, --accent-btn, ikon plus): menuju /new; di /backups berubah jadi "Backup sekarang" (memicu tombol di halaman); disembunyikan di /new, /add, dan detail server (di sana ia mengambang di atas konsol). Jarak 19px ke tabbar.
- `viewport-fit=cover` di layout: tanpa itu env(safe-area-inset-*) tetap 0 dan tabbar menempel ke home indicator.
- `@media (pointer: coarse)`: tombol/input minimal 40px, chip 44px — sentuh dideteksi dari input, bukan lebar layar (tablet 1024 juga jari).
- Strip tab detail bergulir satu baris (bukan wrap dua baris): tinggi header tidak boleh berubah saat tab berpindah.

### Status pill & meter (signature)
- **Status:** titik 7px + kata; empat keadaan (hidup hijau, berhenti abu, tak terjangkau merah, lag
  amber) dengan cincin `0 0 0 3px <wash>` pada titik.
- **Meter RAM:** pil 6px `--line` dengan isi aksen; melewati ambang menjadi amber lalu merah. Angka
  `3112/6144` selalu di sebelahnya, tabular, rata kanan.
- **Avatar pemain** digambar lokal (inisial + hue dari nama). Tanpa CDN: panel harus jalan di LAN
  offline dan nama pemain tidak boleh keluar jaringan.

### Pemilih mesin (wizard langkah 7)
- **Bentuk:** satu daftar `.pick` — baris `radio native + IP mesin + keterangan mono + chip status`,
  dibungkus satu border `--line` radius 12px, pemisah `--line` antar baris. Judul grup memakai
  `.set-group h3` (label + keterangan + garis), sama seperti tab Pengaturan.
- **Isi:** hanya mesin dari tabel `hosts` yang **belum** punya server — `IP`, keterangan
  `belum ada server`, chip `agent siap`. Mesin yang sudah menjalankan server tidak didaftar; server
  kedua di mesin itu dibuat lewat baris `Ketik IP mesin` (agent sudah ada, password SSH opsional).
- **Kenapa difilter:** langkah ini menanyakan "mesin mana yang masih kosong". Daftar campur
  (mesin berserver + mesin kosong) membuat operator mengira sedang memilih server, dan mesin yang
  sudah punya server tampak seperti target yang setara.
- **Terpilih:** latar `--accent-soft` + IP beraksen; radio asli, jadi keyboard dan pembaca layar
  bekerja tanpa ARIA buatan. Mesin pertama dipilih otomatis.
- **≤560px:** keterangan turun ke baris kedua (indentasi 26px), chip tetap rata kanan baris
  pertama; sub-form IP kehilangan indentasi kiri. Terukur tanpa overflow di 390px.

### Console (signature)
- Panel gelap `--console-void`, bar judul `--console-bar`, log 12px mono `--console-ink`, dan baris
  perintah berprompt `container@minecraft~`. Level log diwarnai (`e` merah, `w` amber, `i` biru-abu,
  `g` hijau). Posisi scroll dipertahankan — hanya melompat ke bawah bila pembaca sudah di bawah.
- Dua nama kelas untuk satu permukaan: `.term*` (jalur lama) dan `.console` (dipakai `WingsConsole`,
  yang dulu tidak punya aturan sama sekali — latar transparan, padding 0, teks ink di atas `--bg`
  terang). Keduanya wajib memakai latar `#0b1017` dan teks `#a9b9c9`; jangan menambah permukaan
  gelap ketiga.
- Tombol daya hanya satu set, di kepala halaman. Bar keadaan di atas konsol (`ctrl-bar`) menyatakan
  status/pemakaian, bukan mengulang Start/Restart/Stop/Kill — dua set identik berjarak 122px pada
  satu layar memaksa pengguna memilih di antara dua kontrol yang sama.

### States
- **Loading:** baris skeleton (gradient `--line`→`--panel-2`, animasi 1.5s) untuk muat pertama.
- **Empty:** ikon 22px + judul + satu kalimat sebab + satu aksi berikutnya. Tidak pernah sekadar
  "tidak ada data".
- **Error:** banner `--bad-soft` yang menyebut kegagalan dan tombol coba lagi; agent yang tidak
  menjawab dilaporkan sebagai "agent tidak menjawab", bukan `fetch failed` mentah.
- **Toast:** kanan bawah, 12.5px, slide 160ms; varian `.err` memakai wash merah.

## Do's and Don'ts

### Do:
- **Do** patok lebar kolom tabel secara eksplisit (`colgroup` + `table-layout: fixed`) dan ukur dari
  nilai terpanjang yang nyata.
- **Do** pasangkan setiap warna status dengan kata keadaannya.
- **Do** pakai satu aksen indigo untuk aksi/seleksi, dan `--accent-btn` (bukan `--accent`) untuk isi
  tombol primer.
- **Do** deklarasikan elevasi sekali: border 1px untuk panel, bayangan hanya untuk overlay.
- **Do** pakai monospace hanya untuk nilai mesin (alamat, berkas, log), lebih kecil dari teks
  sekitarnya.
- **Do** jaga gerak ≤180ms dan hormati `prefers-reduced-motion` untuk animasi masuk view.
- **Do** gambar ikon dan avatar lokal sebagai SVG/inisial; 16px, `stroke-width: 1.6`.

### Don't:
- **Don't** menambahkan gradien, blur, glass, atau glow dekoratif — dunia itu sudah dipensiunkan.
- **Don't** memakai warna sebagai satu-satunya penanda keadaan.
- **Don't** memakai webfont, ikon font, avatar CDN, atau aset jaringan lain; panel harus utuh di LAN
  tanpa internet.
- **Don't** membiarkan tabel auto-layout pada data live; kolom yang bergeser tiap detik adalah bug.
- **Don't** memakai kartu sebagai struktur halaman; tabel yang memuat data.
- **Don't** membuat bayangan di atas border pada elemen yang sama.
- **Don't** menaruh aksi destruktif sebagai tombol terisi penuh.

## Motion

180ms ease-out untuk hover/state, 160ms fade view, 600ms progress ring, 300ms slide pop-up. Tidak
ada yang mendekorasi. Isi meter bertransisi 350ms supaya angka live tidak berkedip. Animasi masuk
view hanya dijalankan di dalam `prefers-reduced-motion: no-preference`.

## Polling

- Status penuh (log, pemain, mods, state service, backup) disegarkan tiap 5s.
- CPU / RAM / TPS / pemain disegarkan tiap 1s lewat endpoint ringan (`/metrics`, ~160 byte, tanpa
  log, tanpa spawn `systemctl` di jalur panas).
- TPS berasal dari worker latar (spark menjawab ~2s), jadi jalur 1s tidak pernah memblokir; daftar
  pemain mengikuti sampel status 5s.
- Hanya angkanya yang ditambal di tempat; tabel dan strip tidak pernah dibangun ulang oleh poller 1s.
- Tab tersembunyi berhenti polling; fetch pertama tetap jalan walau tab di latar.
- `/api/provision/status` dipoll 1.5s **hanya saat ada job berjalan**, 20s saat tidak ada — banner
  ini hidup di setiap halaman panel, jadi interval tetap 1.5s berarti 40 request/menit selamanya.
- `dbReapStaleJobs()` di route itu hanya jalan kalau job terakhir masih `running` dan sudah lewat 30
  menit; sebelumnya ia melakukan UPDATE di setiap poll.

## Bundle

- `@supabase/supabase-js` (~241 KB decoded) **tidak boleh** diimpor statis dari halaman mana pun yang
  tidak memakai OAuth saat mount. `/login` memakainya hanya setelah tombol Google diklik atau login
  email gagal dan jatuh ke Supabase — keduanya `await import()`. Sebelum perbaikan ini chunk raksasa
  itu ikut di 8 chunk pertama `/login`; sekarang tidak diunduh sama sekali pada jalur normal.
- Logo: `logo-480.webp` (62 KB, kotak 236px @2x) untuk kolom merek, `logo-88.png` (20 KB) untuk mark
  40px. Jangan pakai `logo-560.webp` (100 KB) atau `logo-192.png` (74 KB) di kotak kecil.

## Detail view

- Header: nama server + `loader version · address · state` dan tombol kembali. Hapus destruktif
  hanya ada di daftar Servers, tidak pernah di sini.
- Start / Restart / Stop di atas panel Status di kolom kanan (pindah ke paling atas saat kolom
  menumpuk); Start membawa aksen.
- Tab di atas konsol; Console menampilkan terminal, tab lain (Pemain / Mods / Backup / Resource /
  Pengaturan / Berkas / Versi) menggantinya dengan panelnya sendiri.
- Tab aktif hidup di URL (`?tab=`), jadi refresh dan tombol back tetap bermakna.
- Kolom kanan sticky: **Status** (angka hidup) di atas **Info server** (fakta statis). Alamat dan
  disk hanya di Status — mengulangnya adalah bug.
- Tab **Resource** memiliki memori JVM: Xms, Xmx, RAM node, cap turunan, argumen `ExecStart` nyata,
  dan editor RAM. Pengaturan memori adalah tugas, bukan pandangan sekilas — tidak ada di kolom yang
  selalu terlihat.

## Settings & files

- Settings menyunting `server.properties` berkelompok menurut maksud: Umum / Permainan / Akses /
  Jaringan / Kinerja / Lanjutan, dengan jumlah field per grup.
- Dirty state: label yang berubah jadi aksen, header menyebut jumlah perubahan, Save disabled sampai
  ada perubahan. Refresh 5 detik tidak boleh me-render ulang tab ini saat menyunting — form memegang
  state-nya sendiri dan mengambil `/properties` sekali, jadi poll provider tidak bisa mencapainya.
- Files: penjelajah direktori dengan ukuran + mtime; berkas teks terbuka di editor inline; tulis
  dibatasi ekstensi teks di dalam folder server.

## Browser surfaces

Seleksi memakai `--accent-soft`, scrollbar tipis 11px yang diwarnai dari palet, `:focus-visible`
ring 2px aksen (offset 2px, radius 4px), caret dan placeholder dari token.

## Surfaces

Peta layar yang benar-benar dikirim panel ini, seperti terlihat di `http://192.168.1.45:8080`.

### Dashboard (`/`)
Header halaman (`Dashboard`, subjudul `3 server · 1 hidup`) + aksi `Buat server` (primer) dan
`Tambah agent` → summary strip 4 KPI + sparkline TPS → panel `Server` berisi tabel
(nama+loader, status, alamat, pemain, TPS, CPU, meter RAM, `Detail`) → dua panel bawah
(`Backup terakhir`, `Mesin & agent`). Tabel di sini **tanpa** kolom Hapus; menghapus hanya mungkin
dari `/servers`.

### Servers (`/servers`)
Daftar, bukan tabel: `.srvrow` = grid `minmax(0,1fr) 116px auto` — identitas (nama + satu baris
meta), chip keadaan, lalu aksi. Satu aksi kontekstual per baris (`Hidupkan` saat mati, `Hentikan`
saat hidup) plus menu `⋯` berisi Konsol / Salin alamat / Mulai ulang; tidak ada empat tombol setara.
`Hentikan` dan `Mulai ulang` lewat `ConfirmDialog` yang menyebut nama server dan akibatnya.

Keadaan dilaporkan dengan kata yang berbeda per sebab: Wings menjawab `running`/`starting`/`stopped`/
`crashed`, Wings diam dalam 1,4 detik → `tak menjawab`, Wings menolak → `tak terjangkau`. API
mengirim `state_probe` (`live`/`timeout`/`error`) supaya panel tidak pernah menyatukan tiga fakta
berbeda jadi satu kata. Saat semua baris buta, satu `.blindnote` di atas daftar menjelaskan sebabnya
dan tautan per baris turun jadi `.quiet` — enam tombol identik hanya mengulang kalimat yang sama.

Panel menyegarkan diri tiap 5 detik (berhenti saat `document.hidden`) dan mencetak `Diperbarui pukul
HH.MM.SS` di `.ph2 .right`; penyegaran yang gagal tidak mengosongkan daftar — ia menandai data basi
di banner dan di label waktu.

### Detail server (`/servers/<id>?tab=`)
Header: `← Semua server`, nama server, dan baris `loader version · address · state` dengan chip
status. Dua kolom `minmax(0,1fr) 306px`: kiri berisi tombol `Start` / `Restart` / `Stop` (Start
aksen) di atas panel konsol; kanan sticky berisi panel `Status` (angka hidup) dan `Info server`
(fakta statis). Delapan tab bergaris bawah, 12.5px, padding `6px 11px`: Console, Pemain, Mods,
Backup, Resource, Pengaturan, Berkas, Versi. Console = terminal gelap + baris perintah
`Ketik perintah server…` + tombol `Kirim`.

### Mods / Plugins (`/mods`)
Empat panel bertumpuk: `Server tujuan` (select server), `Cari di Modrinth` (input teks + tombol
`Cari`, hasil pencarian memasang jar langsung, tiap hasil dengan ikon 28px), `Sering dipakai`
(rekomendasi Modrinth `index=downloads` per loader+versi server, grid kartu ikon 40px + judul +
jumlah unduhan singkat + tombol `Pasang`; 8 kartu per halaman dengan paginasi `‹ Kembali 1 2 3 …
Lanjut ›` — agent `op=popular` menerima `limit`+`offset` dan mengirim `more`; ikon dari
cdn.modrinth.com dengan fallback inisial), dan `Terpasang` (daftar jar dengan ikon 28px — slug dari
`mods.json` di-lookup batch lewat `GET /api/server/<id>/mods/icons`, fallback inisial — aksi `Hapus`
per berkas). Tidak ada tabel — ini daftar berkas, jadi
baris tipis dengan aksi teks. Ikon mod = gambar proyek Modrinth, bukan emoji: panel sudah bergantung
internet untuk pencarian/pemasangan; offline, rekomendasi menampilkan teks galat dan daftar terpasang
tetap jalan.

### Backups (`/backups`)
Panel `Server` (select) + tombol primer `Backup sekarang`, lalu panel `Arsip · <nama server>`
berisi tabel `Nama | Ukuran | Dibuat | aksi` dengan aksi per baris `Zip` (konversi `.tar.gz`),
`Unduh`, `Hapus`. Aksi destruktif tetap teks merah, bukan tombol terisi.

### Buat server (`/new`)
Wizard dengan rail langkah 212px (sticky, nomor tetap terlihat saat labelnya hilang di layar
sempit) + panel langkah. Preset awal dirender sebagai chip: Survival World, Creative Hub, SMP
Server, Mini Games, Modded World. Navigasi `Kembali` / `Berikutnya` di kaki panel, progress bar
tipis di atas. Selama provisioning, langkah terakhir menampilkan ring progres + log langkah.
Langkah 7 (`Mesin`) memakai satu daftar mesin dari tabel `hosts` yang belum punya server (lihat
Components), ditambah satu baris `Ketik IP mesin` untuk memasang agent atau menambah server kedua di
mesin yang sudah ada — bukan dropdown server + kolom IP terpisah.

### Node (`/add`)
Enam panel, satu bagian per panel — bukan satu panel panjang berisi empat blok tanpa judul
(dulu 1677px dengan pemisah `border-top`). `Daftar node` (satu baris per mesin), `Mesin: <nama>`
(empat sel angka: RAM, disk, server/egg, koneksi Wings), lalu `Domain & host publik`, `Alokasi port`,
`Alamat server`, dan `Tambah node (mesin lain)` masing-masing sebagai panel sendiri. Sub-judul di
dalam panel (`.pad h3`) satu tingkat DI BAWAH judul panel: 12.5px/650 uppercase, bukan default
peramban 16.38px/700 yang melompati judul panelnya sendiri. Empat sel angka memakai bentuk strip KPI
yang sama dengan dashboard: label mono 10.5px uppercase, angka mono 18px tabular. Aksi: `uji koneksi`,
`config.yml node ini`, `pilih`, `hapus`. Halaman ini satu-satunya tempat yang meminta kredensial;
password tidak pernah ditampilkan kembali.
Model: `hosts` = registry NODE (base agent `:8090`) — `dbUpsertHost` dipanggil dengan URL + token
provisioner, bukan agent milik server, sehingga satu mesin multi-server tetap satu baris. Wizard
langkah 7 memakai `GET /api/hosts` (NodeView): node kosong masuk daftar "Mesin tanpa server", node
sibuk masuk daftar terpisah dengan keterangan `n server: nama, nama`, dan `Ketik IP mesin` untuk
mesin yang belum ada agent-nya. Dashboard panel bawah berganti judul `Node` dengan data yang sama.

## Known ceilings

- Sparkline butuh dua sampel poll untuk beralih dari rata-rata jendela ke riwayat poll nyata.
- Label langkah wizard hilang di bawah 860px (nomornya tetap).
- Belum ada autentikasi: siapa pun di LAN bisa membuka panel.
