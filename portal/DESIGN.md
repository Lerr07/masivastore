---
name: MasivaStore Portal
description: Portal publik sewa server Minecraft Java (Fabric & Paper) dengan panel sendiri.
colors:
  bg: "#171717"
  bg-deep: "#0f0f0f"
  card: "#1b1b1b"
  card-2: "#202020"
  line: "#242424"
  line-2: "#2e2e2e"
  line-3: "#3a3a3a"
  ink: "#fafafa"
  ink-2: "#c2c2c2"
  mut: "#a0a0a0"
  sage: "#7FAA5E"
  sage-deep: "#5f8a42"
  sage-soft: "rgba(127,170,94,0.16)"
  sage-line: "rgba(127,170,94,0.32)"
  on-sage: "#12180d"
  mask-solid: "#000000"
  mask-soft: "rgba(0,0,0,0.4)"
typography:
  display:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(34px, 5.2vw, 62px)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(24px, 3vw, 34px)"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  headline-sm:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(28px, 4vw, 42px)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(28px, 4vw, 40px)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  subtitle:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  lede:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  price:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Source Code Pro', ui-monospace, Menlo, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 500
    letterSpacing: "0.8px"
  code:
    fontFamily: "'Source Code Pro', ui-monospace, Menlo, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.9
  ui:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  ui-strong:
    fontFamily: "Sora, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.45
  wordmark:
    fontFamily: "'Press Start 2P', ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    letterSpacing: "0em"
rounded:
  hair: "2px"
  xs: "4px"
  code: "5px"
  sm: "8px"
  md: "9px"
  lg-chunk: "12px"
  lg: "16px"
  pill: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "22px"
  xl: "32px"
  section: "72px"
components:
  button-primary:
    backgroundColor: "{colors.sage}"
    textColor: "{colors.on-sage}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-primary-hover:
    backgroundColor: "{colors.sage}"
    textColor: "{colors.on-sage}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "{colors.bg-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  plan-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "22px"
  input-field:
    backgroundColor: "{colors.bg-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  chip-tag:
    backgroundColor: "transparent"
    textColor: "{colors.sage}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "3px 9px"
  nav-link:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    padding: "9px 10px"
---

# Design System: MasivaStore Portal

## Overview

**Creative North Star: "The Night Server Room"**

Ruangan gelap, sunyi, dan rapi: dinding hampir hitam, satu deret lampu indikator hijau yang menyala tenang, dan satu layar konsol yang menampilkan log berjalan. Itulah nada portal ini — bukan neon yang berteriak, bukan pula bumi hangat yang ramah berlebihan. Latar `#171717` dan lapisan kartu `#1b1b1b` menjaga ruang tetap redup; hijau sage bekerja seperti LED status: hadir hanya di tempat yang perlu dibaca sebagai "aktif" — CTA, harga, aksen headline, label bagian.

Kepadatan sedang ke longgar. Setiap bagian punya ruang napas lebar (72px vertikal, kontainer 1120px) dan dipisahkan garis rambut 1px, bukan bayangan. Tipografi Sora membawa kesan geometris dan modern; monospace Source Code Pro dipakai untuk semua label huruf besar berspasi lebar, angka, dan log konsol — inilah yang membuat halaman terasa seperti perangkat yang dioperasikan, bukan brosur.

Identitasnya datang dari dua hal yang jarang bertemu: wordmark pixel-art 8-bit (Press Start 2P, logo maskot) dan tata letak SaaS yang bersih. Kontras itu disengaja — Minecraft di dalam disiplin produk. Yang ekspresif dibatasi ke hero (mockup konsol blur di atas ilustrasi dunia) dan wordmark; sisanya tenang dan patuh.

**Key Characteristics:**
- Tema gelap satu arah, tanpa mode terang.
- Satu aksen saja: hijau sage `#7FAA5E`, dipakai hemat (<10% permukaan).
- Kedalaman tonal (kartu lebih terang dari latar), bukan bayangan.
- Garis rambut 1px sebagai pemisah bagian, bukan kotak berbingkai tebal.
- Monospace huruf besar untuk label, angka, dan konsol.
- Sudut membulat lembut: 8px input, 12px kartu kecil, 16px kartu paket, pill untuk tombol dan tag.

## Colors

Palet dua keluarga: tangga abu-abu hampir netral yang hangat-sedikit, dan satu hijau sage ber-chroma rendah yang berfungsi sebagai aksen tunggal.

### Primary
- **Indicator Sage** (`#7FAA5E`): seluruh aksen. Tombol primer, tautan teks, `em` di headline hero, ikon spesifikasi, angka statistik, label mono, border kartu unggulan, garis atas langkah order.
- **Indicator Sage Deep** (`#5f8a42`): hanya untuk hover/tekanan pada permukaan sage dan untuk gradien tepi bawah.
- **Sage Wash** (`rgba(127,170,94,0.16)`) dan **Sage Hairline** (`rgba(127,170,94,0.32)`): latar tile ikon, latar kartu unggulan, border ber-aksen, grid latar halaman. Selalu transparan, tidak pernah solid.
- **On-Sage Ink** (`#12180d`): teks di atas permukaan sage. Hampir hitam kehijauan, bukan putih — putih di atas sage gagal kontras.

### Neutral
- **Room Black** (`#171717`): latar halaman dan latar header sticky (86% opasitas + blur 10px).
- **Deep Well** (`#0f0f0f`): permukaan tenggelam — input, tombol sekunder, latar panel konsol.
- **Card Slate** (`#1b1b1b`) dan **Card Slate Raised** (`#202020`): permukaan terangkat.
- **Hairline** (`#242424`), **Hairline Strong** (`#2e2e2e`), **Hairline Max** (`#3a3a3a`): pemisah bagian, border kartu, border kontrol.
- **Ink** (`#fafafa`): teks utama dan judul.
- **Ink Soft** (`#c2c2c2`): paragraf dan tautan nav.
- **Muted** (`#a0a0a0`): keterangan, isi FAQ, teks sekunder di kartu.

### Named Rules
**The One Lamp Rule.** Sage hanya untuk elemen yang menyatakan keadaan: aksi utama, tautan, atau status "paling pas". Kalau sebuah blok tidak butuh dibaca sebagai aktif, warnanya netral.

**The No-White-On-Sage Rule.** Teks di atas sage selalu `#12180d`. Putih di atas `#7FAA5E` hanya mencapai rasio ~2,4:1; hitam-kehijauan mencapai 6,7:1.

**The Wash Only Rule.** Sage tidak pernah dipakai sebagai blok latar penuh kecuali tombol primer. Selain itu selalu dalam bentuk wash transparan (0.12–0.16) atau garis rambut (0.32).

## Typography

**Display Font:** Sora (fallback `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`)
**Body Font:** Sora (sama; satu keluarga untuk semua teks non-mono)
**Label/Mono Font:** Source Code Pro (`ui-monospace, Menlo, Consolas`)
**Wordmark Font:** Press Start 2P (khusus logo teks brand)

**Character:** Satu keluarga sans geometris dengan monospace teknis. Sora memberi kesan modern dan sedikit dingin; Source Code Pro menarik halaman kembali ke dunia terminal. Tidak ada serif, tidak ada keluarga ketiga.

### Hierarchy
- **Display** (600, `clamp(34px, 5.2vw, 62px)`, 1.08, tracking -0.02em): hanya H1 hero, dibatasi `14ch` dengan `text-wrap:balance`.
- **Headline** (400, `clamp(24px, 3vw, 34px)`, 1.25): H2 tiap bagian. Bobot regular disengaja — bobot tebal sudah dipakai display.
- **Title** (500, 20px, 1.3): nama paket; 16px untuk judul fitur dan H3 dalam prosa; 15px untuk judul langkah dan summary FAQ.
- **Body** (400, 16px, 1.5): teks dasar. Paragraf dibatasi 50ch (hero), 62ch (kepala bagian), 72ch (prosa); baris panjang dikoreksi `text-wrap:pretty`.
- **Label** (500, 13px mono, tracking 0.8px, UPPERCASE): kicker bagian, header kolom footer, header tabel, tag paket (11px, tracking 1.1px).
- **Code** (400, 12.5px mono, 1.9): log konsol hero dan `<code>` inline (13px).

### Named Rules
**The Mono Means Machine Rule.** Monospace hanya untuk hal yang dibaca sistem atau dibaca seperti output sistem: label, angka, kode, log. Paragraf penjelas tidak pernah mono.

**The Two-Weight Rule.** Display 600, kepala bagian 400, judul 500, body 400. Tidak ada 700+; penekanan memakai warna atau ukuran, bukan bobot lebih berat.

**The Kicker After Rule.** Kicker mono selalu diletakkan **setelah** H2, bukan sebelumnya — label memberi konteks pada judul yang sudah dibaca, bukan menunda judul.

## Layout

Kontainer tunggal `.wrap` maksimal **1120px** dengan padding horizontal 24px, selalu terpusat. Setiap bagian (`section`) memakai padding vertikal **72px** dan dipisahkan garis rambut bawah 1px; bagian terakhir memakai `.last` tanpa garis.

Grid memakai `auto-fit` + `minmax` sehingga tidak butuh breakpoint untuk berubah kolom:
- Kartu paket & fitur: `repeat(auto-fit, minmax(min(270px, 100%), 1fr))`, gap 16px.
- Grid 2 kolom (kontainer lebar): `minmax(min(300px, 100%), 1fr)`.
- Langkah order: `minmax(220px, 1fr)`.
- Halaman order: `minmax(0, 1.15fr) minmax(0, 0.85fr)`.
- Footer: `minmax(0, 1.6fr) repeat(4, minmax(0, 0.8fr))`, gap 28px.

Hero memakai tinggi `min(84vh, 660px)` dengan padding 88px atas / 84px bawah, kolom teks dibatasi `min(100%, 52%)`, dan mockup konsol `.hero-term` **absolut** di kanan, lebar `min(46%, 470px)`, terpusat vertikal.

Ritme spasial: 8 / 12 / 16 / 22 / 32 px. Jarak antar blok dalam kartu 16px; padding kartu 22px (18px untuk varian rapat yang sudah dihapus); gap antar item daftar 9px.

**Breakpoint:**
- **≤1100px** — konsol hero berhenti mengambang (`position:static`), kolom teks jadi 100%, H1 lepas dari 14ch.
- **≤900px** — nav desktop diganti `<details>` CSS-only (`.nav-menu`), hero jadi satu kolom dengan scrim vertikal, grid footer 2 kolom, halaman order 1 kolom, padding bagian 52px.
- **≤430px** — wordmark jadi ikon saja (`font-size:0`), CTA menumpuk penuh lebar, tombol `min-height:44px`.

## Elevation & Depth

Sistem ini **tonal, bukan berbayang**. Kedalaman dibaca dari tiga permukaan: `#0f0f0f` (tenggelam: input, tombol sekunder, panel konsol), `#1b1b1b` (kartu di atas latar), dan `#171717` (latar). Tidak ada kartu yang tampak melayang diam-diam.

Bayangan hanya muncul dalam tiga peran sempit: panel konsol hero (dua lapis: ambient hitam + glow sage), header sticky (border + blur, tanpa bayangan), dan dropdown nav mobile (blur latar, tanpa bayangan).

### Shadow Vocabulary
- **Console Float** (`box-shadow: 0 24px 60px -30px rgba(0,0,0,0.9)`): hanya untuk `.hero-term` saat mengambang di atas ilustrasi.
- **Console Glow** (`box-shadow: 0 18px 50px -28px rgba(127,170,94,0.5)`): pantulan sage tipis di bawah panel konsol; satu-satunya bayangan berwarna.
- **Header Blur** (`backdrop-filter: blur(10px)` dengan latar `rgba(23,23,23,0.86)`): header sticky dan dropdown mobile.

### Named Rules
**The Flat-By-Default Rule.** Permukaan datar saat diam. Bayangan adalah pengecualian untuk satu elemen yang benar-benar mengambang, bukan hiasan kartu.

**The Hairline Rule.** Pemisahan dilakukan dengan garis 1px (`#242424`–`#3a3a3a`) atau perbedaan satu langkah permukaan. Kalau butuh bayangan untuk memisahkan dua blok, berarti warnanya salah.

## Shapes

Bahasa bentuk: persegi membulat lembut, tanpa sudut tajam dan tanpa sudut super bulat kecuali elemen berbentuk kapsul.

- **8px** — input, select, textarea, tile ikon fitur (9px), tautan di dropdown, `<code>` (5px).
- **12px** — kartu kecil, panel konsol hero, accordion FAQ, panel pembayaran, kotak tabel.
- **16px** — kartu paket, kartu formulir.
- **9999px (pill)** — semua tombol, tag paket, scrollbar thumb.

Border selalu 1px, tidak pernah 2px; satu-satunya garis tebal adalah `border-left: 2px` pada `.note` dan `border-top: 1px` berwarna sage pada `.step`. Ikon bergaya garis (stroke 1.6–1.7, `stroke-linecap:round`), bukan ikon terisi. Radius sudut sengaja tidak dipakai pada tabel dan header — keduanya persegi dan hanya dibungkus wadah membulat.

## Components

### Buttons
- **Shape:** kapsul penuh (`9999px`), padding `10px 20px`, font 500 14px/1.14 Sora, `inline-flex` dengan gap 8px.
- **Primary:** latar sage, border sage, teks `#12180d` 600. Hover `filter:brightness(1.08)` — warna tidak bergeser hue, hanya terang.
- **Secondary:** latar `#0f0f0f`, border `#3a3a3a`, teks `#fafafa`. Hover border naik ke `#fafafa`.
- **Ghost:** latar transparan, border `var(--sage-line)`. Untuk aksi sekunder di atas latar gelap.
- **Focus:** `outline: 2px solid var(--sage)`, `outline-offset: 3px`, radius 4px — global, berlaku untuk semua kontrol.
- **Mobile ≤430px:** `min-height:44px`, CTA hero melebar penuh dan menumpuk.

### Chips (tag paket)
- **Style:** transparan dengan border `rgba(127,170,94,0.32)`, teks sage, mono 11px tracking 1.1px UPPERCASE, padding `3px 9px`, pill.
- **State:** hanya muncul pada satu kartu (`paling pas`); tidak interaktif, tidak ada varian terpilih.

### Cards / Containers
- **Corner Style:** 16px untuk kartu paket dan form; 12px untuk accordion, panel bayar, kotak tabel.
- **Background:** `#1b1b1b` (`--card`); kartu unggulan menambah gradien sage 0.16 → transparan pada 42% atas.
- **Shadow Strategy:** tidak ada — lihat Elevation & Depth.
- **Border:** 1px `#2e2e2e`; kartu unggulan 1px `rgba(127,170,94,0.32)`.
- **Internal Padding:** 22px; struktur `flex column` gap 16px dengan daftar spesifikasi `flex:1` sehingga tombol selalu menempel dasar kartu (semua kartu sama tinggi).

### Inputs / Fields
- **Style:** latar `#0f0f0f`, border 1px `#3a3a3a`, radius 8px, padding `10px 12px`, font 400 14px Sora, `caret-color` sage.
- **Focus:** border berubah ke `var(--sage)` — satu-satunya perubahan, tanpa glow atau ring tambahan (ring global `:focus-visible` tetap berlaku untuk keyboard).
- **Label:** 13px `#c2c2c2`, di atas field, gap 6px.
- **Error:** tidak ada state error bawaan; validasi dilakukan dengan mengunci input (digit-only) dan pesan teks, bukan border merah.

### Navigation
- **Style:** header sticky 60px, latar `rgba(23,23,23,0.86)` + blur 10px, border bawah `#242424`. Tautan 14px 500 `#c2c2c2`, hover & `aria-current` jadi `#fafafa`.
- **Desktop:** nav inline di kanan, dua tombol (`Masuk panel` ghost, `Sewa sekarang` primary).
- **Mobile ≤900px:** nav inline disembunyikan; diganti `<details class="nav-menu">` CSS-only dengan panel blur `rgba(12,12,12,0.96)`, radius 12px, mengarah `left:0` agar tidak keluar layar 390px.

### Console Panel (signature)
`.hero-term` — mockup terminal yang meniru panel MC Manager: bar judul dengan tiga kotak status, lalu `<pre>` berisi enam baris log (`Loading 11 mods`, `fabric-api, lithium, c2me`, `Preparing level world`, `Done (4.812s)!`, dua baris join). Latar `#0f0f0f`, border `rgba(127,170,94,0.32)`, blur 7px di belakangnya sehingga ilustrasi dunia tetap terlihat samar. Inilah satu-satunya elemen yang menunjukkan produk, bukan menjelaskannya.

### Spec Row (signature)
Baris spesifikasi paket: ikon SVG garis 15px berwarna sage (RAM = chip, CPU = prosesor, Disk = silinder, Slot = dua orang, fallback = centang), lalu `<b>Label</b> · nilai` dalam 14px. Semua tujuh kartu menampilkan lima baris penuh — tidak ada disclosure "detail lengkap".

## Do's and Don'ts

### Do:
- **Do** pakai `#12180d` untuk teks di atas sage, dan pertahankan rasio ≥4,5:1 (terukur: 6,67:1 sage di latar, 6,72:1 teks di tombol).
- **Do** batasi aksen sage ke satu peran per blok: satu CTA primer, satu angka sorotan, satu border unggulan.
- **Do** pakai monospace UPPERCASE 13px tracking 0.8px untuk label bagian dan header kolom.
- **Do** letakkan kicker mono setelah H2.
- **Do** samakan radius per jenis permukaan: 8px kontrol, 12px panel, 16px kartu, pill tombol.
- **Do** jaga kontainer 1120px dan padding bagian 72px; turunkan ke 52px hanya di ≤900px.
- **Do** pertahankan `text-wrap:balance` pada heading dan `pretty` pada paragraf panjang.

### Don't:
- **Don't** tambahkan warna aksen kedua, gradien dekoratif, atau hue selain keluarga abu-abu dan sage.
- **Don't** pakai putih untuk teks di atas sage atau sage untuk teks body panjang.
- **Don't** beri bayangan pada kartu diam; kedalaman datang dari langkah tonal.
- **Don't** pakai border lebih dari 1px kecuali `.note` (2px kiri) dan `.step` (1px atas berwarna).
- **Don't** campur keluarga font ketiga; Press Start 2P hanya untuk wordmark brand.
- **Don't** pakai bobot >600; hierarki dibangun dari ukuran, warna, dan spasi.
- **Don't** sembunyikan spesifikasi paket di balik disclosure; semua baris tampil.
- **Don't** aktifkan `scroll-behavior:smooth` saat mengukur posisi elemen — set `auto` dulu (sudah ditangani media `prefers-reduced-motion`).
