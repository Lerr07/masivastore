// Satu tempat untuk semua isi portal: brand, kontak, paket, fitur, FAQ.
// Ganti nilai di sini → seluruh halaman, metadata, sitemap, dan JSON-LD ikut berubah.

export const site = {
  brand: "MasivaStore",
  tagline: "Sewa server Minecraft Java (Fabric & Paper)",
  footerNote:
    "MasivaStore adalah penyedia server minecraft dengan harga terjangkau, dengan dukungan pengguna yang baik.",
  description:
    "Sewa server Minecraft Java Edition dengan panel sendiri: console langsung, backup harian yang bisa dipulihkan, pemasangan mod dari Modrinth, dan jadwal otomatis. Kuota RAM dan CPU benar-benar ditegakkan.",
  // Ganti ke domain asli setelah DNS + HTTPS siap. Dipakai untuk canonical, sitemap, OG.
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://masivastore.my.id",
  // Nomor WhatsApp admin. Kosong = tombol WhatsApp disembunyikan (bukan nomor palsu).
  wa: (process.env.NEXT_PUBLIC_WA || "").replace(/[^\d]/g, ""),
  ogImage: "/og.png",
  // Halaman masuk panel klien. Saat domain siap: https://panel.domain-kamu/login
  panelUrl: process.env.NEXT_PUBLIC_PANEL_URL || "https://panel.masivastore.my.id/login",
};

// Isi URL yang masih kosong; yang kosong tidak dirender jadi tautan.
export const social = {
  whatsapp: site.wa ? `https://wa.me/${site.wa}` : "",
  discord: "",
  tiktok: "",
  instagram: "",
};

/** true hanya kalau nomor WhatsApp benar-benar diisi (10–15 digit). */
export const waReady = /^\d{10,15}$/.test(site.wa);

/** null kalau nomor belum diisi — pemanggil wajib menyembunyikan tautannya. */
export const waLink = (text) =>
  waReady ? `https://wa.me/${site.wa}?text=${encodeURIComponent(text)}` : null;

// Cermin lib/plans.ts di panel — harga, disk, dan slot di sini harus sama dengan
// yang dipotong dari saldo klien. id wajib cocok dengan PlanId panel.
export const plans = [
  {
    id: "dirt",
    name: "Dirt (Starter)",
    hot: false,
    price: 8000,
    ram: "1 GB",
    specs: [
      ["RAM", "1 GB"],
      ["CPU", "100%"],
      ["Disk", "5 GB"],
      ["Slot", "5 pemain"],
      ["Cocok untuk", "Bedrock vanilla, testing, atau proxy BungeeCord"],
    ],
  },
  {
    id: "wood",
    name: "Wood (Basic)",
    hot: true,
    price: 16000,
    ram: "2 GB",
    specs: [
      ["RAM", "2 GB"],
      ["CPU", "100%"],
      ["Disk", "10 GB"],
      ["Slot", "10 pemain"],
      ["Cocok untuk", "Paper/Purpur 1-5 plugin ringan, atau Bedrock"],
    ],
  },
  {
    id: "stone",
    name: "Stone (Standard)",
    hot: false,
    price: 24000,
    ram: "3 GB",
    specs: [
      ["RAM", "3 GB"],
      ["CPU", "150%"],
      ["Disk", "15 GB"],
      ["Slot", "15 pemain"],
      ["Cocok untuk", "Plugin menengah atau crossplay GeyserMC"],
    ],
  },
  {
    id: "iron",
    name: "Iron (Plus)",
    hot: false,
    price: 32000,
    ram: "4 GB",
    specs: [
      ["RAM", "4 GB"],
      ["CPU", "200%"],
      ["Disk", "20 GB"],
      ["Slot", "25 pemain"],
      ["Cocok untuk", "SMP, plugin lengkap, atau modpack ringan"],
    ],
  },
  {
    id: "gold",
    name: "Gold (Pro)",
    hot: false,
    price: 48000,
    ram: "6 GB",
    specs: [
      ["RAM", "6 GB"],
      ["CPU", "250%"],
      ["Disk", "30 GB"],
      ["Slot", "35 pemain"],
      ["Cocok untuk", "SMP ramai atau modpack Fabric/Forge menengah"],
    ],
  },
  {
    id: "diamond",
    name: "Diamond (Ultra)",
    hot: false,
    price: 64000,
    ram: "8 GB",
    specs: [
      ["RAM", "8 GB"],
      ["CPU", "300%"],
      ["Disk", "40 GB"],
      ["Slot", "50 pemain"],
      ["Cocok untuk", "Server komunitas, minigames, atau modpack berat"],
    ],
  },
  {
    id: "netherite",
    name: "Netherite (Max)",
    hot: false,
    price: 95000,
    ram: "12 GB",
    specs: [
      ["RAM", "12 GB"],
      ["CPU", "400%"],
      ["Disk", "60 GB"],
      ["Slot", "80 pemain"],
      ["Cocok untuk", "Server publik skala besar atau multi-world"],
    ],
  },
];

export const features = [
  {
    icon: "console",
    title: "Console langsung",
    body: "Kirim perintah server dari browser dan lihat log saat itu juga. Tanpa SSH, tanpa aplikasi tambahan.",
  },
  {
    icon: "backup",
    title: "Backup harian + pulihkan",
    body: "Arsip dibuat otomatis tiap hari. Tombol Pulihkan menyimpan dunia sekarang lebih dulu, jadi salah pilih pun tidak menghilangkan data.",
  },
  {
    icon: "files",
    title: "Berkas & mod",
    body: "Unggah, edit, dan hapus berkas di folder server. Mod dari Modrinth dipasang dari panel, otomatis disaring untuk sisi server.",
  },
  {
    icon: "quota",
    title: "Kuota yang ditegakkan",
    body: "RAM tiap server dikunci terpisah di level sistem. Satu server yang sibuk tidak bisa menghabiskan RAM server lain di mesin yang sama.",
  },
  {
    icon: "cron",
    title: "Jadwal otomatis",
    body: "Backup, restart malam, atau pesan in-game pada jam tertentu. Isi jadwalnya di panel, sistem yang menjalankan.",
  },
  {
    icon: "team",
    title: "Akses teman",
    body: "Beri temanmu akses ke servermu.",
  },
];

export const faqs = [
  {
    q: "Bisa pasang mod sendiri?",
    a: "Bisa. Untuk Fabric, unggah jar ke folder mods lewat panel; untuk Paper, pasang plugin dari katalog Modrinth (disaring khusus server). Mod sisi klien seperti Sodium atau Iris tidak perlu dipasang di server.",
  },
  {
    q: "Versi Minecraft apa saja yang didukung?",
    a: "Paper dan Fabric mengikuti versi yang tersedia di sumber resminya. Saat naik versi, dunia dibackup otomatis dan mod yang belum punya build baru disimpan nonaktif, tidak dihapus.",
  },
  {
    q: "Kalau server mati atau dunia rusak?",
    a: "Buka panel → Backup → Pulihkan. Dunia saat ini disimpan sebagai arsip sebelum-pulihkan, lalu arsip pilihan diekstrak dan server dinyalakan lagi.",
  },
  {
    q: "Bisa upgrade paket di tengah jalan?",
    a: "Bisa, tanpa membuat server baru: RAM dan jatah CPU diubah dari panel, dunia tetap. Perubahan RAM butuh restart singkat.",
  },
  {
    q: "Berapa lama server aktif setelah bayar?",
    a: "Server baru disiapkan dalam hitungan menit. Untuk node baru, unduhan Java dan server jar pertama bisa memakan 10–20 menit tergantung koneksi.",
  },
];

export const steps = [
  {
    n: "01",
    title: "Pilih paket",
    body: "Tentukan RAM, jatah CPU, dan slot pemain. Bingung? Mulai dari Dirt, bisa naik kapan saja.",
  },
  {
    n: "02",
    title: "Kirim pesanan",
    body: "Isi formulir: paket, jenis server, dan versi Minecraft. Pesanan langsung tersusun jadi pesan siap kirim.",
  },
  {
    n: "03",
    title: "Terima akses",
    body: "Setelah pembayaran, kamu dapat alamat server dan akun panel. Server disiapkan dengan versi dan mod yang kamu minta.",
  },
];

export const rupiah = (n) => "Rp" + n.toLocaleString("id-ID");

export const priceLabel = (p) =>
  p.price ? `Rp ${p.price.toLocaleString("id-ID")}/bln` : "Hubungi untuk harga";
