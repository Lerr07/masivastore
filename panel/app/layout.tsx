import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { TaskProvider } from "@/components/providers/TaskProvider";
import "./globals.css";

// Root layout sengaja tanpa shell: /login harus bisa tampil penuh tanpa sidebar.
// Shell panel pindah ke app/(panel)/layout.tsx — URL tidak berubah karena route group.

// viewportFit: "cover" wajib — tanpanya env(safe-area-inset-*) di bawah tetap 0,
// jadi tabbar menempel ke sudut membulat/home indicator.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_PANEL_URL || "https://panel.masivastore.my.id"),
  title: "MasivaStore — Panel Server Minecraft",
  description: "Masuk ke panel MasivaStore untuk mengelola server Minecraft: status, pemain, TPS, backup, dan agent per mesin.",
  // Panel tidak untuk mesin pencari — cegah /login terindeks dan bocor di hasil pencarian.
  robots: { index: false, follow: false, nocache: true },
  alternates: { canonical: "/" },
};

// Dipasang sebelum paint supaya tidak ada kedip terang→gelap. Body sudah ada saat
// skrip ini jalan (diletakkan sebagai anak pertama <body>), jadi tidak perlu DOMContentLoaded.
// Tanpa nilai tersimpan, ikuti sistem operasi — operator sering membuka panel malam hari.
const THEME_SCRIPT = `try{var t=localStorage.getItem('mcm-dark');var d=t==='1'||(t===null&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.body.classList.add('dark');document.documentElement.style.colorScheme='dark'}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <ToastProvider>
          <TaskProvider>{children}</TaskProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
