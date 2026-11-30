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
  wa: process.env.NEXT_PUBLIC_WA || "62XXXXXXXXXX",
  email: "halo@example.com",
  ogImage: "/og.png",
  // Halaman masuk panel klien. Saat domain siap: https://panel.domain-kamu/login
  panelUrl: process.env.NEXT_PUBLIC_PANEL_URL || "https://panel.masivastore.my.id/login",
};

// Isi URL yang masih kosong; yang kosong tidak dirender jadi tautan.
export const social = {
  whatsapp: "https://wa.me/62XXXXXXXXXX",
  discord: "",
  tiktok: "",
  instagram: "",
};

export const waLink = (text) =>
  `https://wa.me/${site.wa}?text=${encodeURIComponent(text)}`;

export const plans = [
  {
    id: "hemat",
    name: "Hemat 1 GB",
    hot: false,
    price: 15000,
    ram: "1024MB",
    specs: [
      ["RAM", "1024MB"],
      ["CPU", "100%"],
      ["Disk", "3072MB"],
      ["Alokasi Port", "2 Port"],
      ["Rekomendasi", "1 - 3 player"],
    ],
  },
  {
    id: "standar",
    name: "Standar 2 GB",
    hot: true,
    price: 30000,
    ram: "2048MB",
    specs: [
      ["RAM", "2048MB"],
      ["CPU", "200%"],
      ["Disk", "6144MB"],
      ["Alokasi Port", "2 Port"],
      ["Rekomendasi", "1 - 5 player"],
    ],
  },
  {
    id: "plus",
    name: "Plus 4 GB",
    hot: false,
    price: 60000,
    ram: "4096MB",
    specs: [
      ["RAM", "4096MB"],
      ["CPU", "200%"],
      ["Disk", "12288MB"],
      ["Alokasi Port", "2 Port"],
      ["Rekomendasi", "1 - 10 player"],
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
    body: "Beri peran Operator atau Penonton untuk satu server saja. Mereka tidak melihat server lain atau data akunmu.",
  },
];

export const faqs = [
  {
    q: "Apakah harus punya akun Minecraft premium?",
    a: "Ya. Server berjalan dengan online-mode aktif, jadi hanya akun resmi yang bisa masuk. Ini juga syarat EULA Minecraft.",
  },
  {
    q: "Bisa pasang mod sendiri?",
    a: "Bisa. Untuk Fabric, unggah jar ke folder mods lewat panel; untuk Paper, pasang plugin dari katalog Modrinth (disaring khusus server). Mod sisi klien seperti Sodium atau Iris tidak perlu dipasang di server.",
  },
  {
    q: "Versi Minecraft apa saja yang didukung?",
    a: "Paper dan Fabric mengikuti versi yang tersedia di sumber resminya. Saat naik versi, dunia dibackup otomatis dan mod yang belum punya build baru disimpan nonaktif — tidak dihapus.",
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
    body: "Tentukan RAM, jatah CPU, dan slot pemain. Bingung? Mulai dari Hemat, bisa naik kapan saja.",
  },
  {
    n: "02",
    title: "Kirim pesanan",
    body: "Isi formulir — pesan otomatis terkirim lewat WhatsApp berisi paket dan nama server.",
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
