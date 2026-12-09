import { redirect } from "next/navigation";
import { BottomBar } from "@/components/shell/BottomBar";
import { Sidebar } from "@/components/shell/Sidebar";
import { authEnabled, currentUser } from "@/lib/auth";

// Verifikasi sesi sungguhan (HMAC) terjadi di sini, bukan di middleware —
// middleware Edge tidak bisa membaca node:crypto/fs, jadi ia hanya cek keberadaan cookie.
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (authEnabled() && !user) redirect("/login");

  const role = user?.role ?? "owner";

  return (
    <div className="app">
      <Sidebar
        me={user ? { name: user.name, role: role === "owner" ? "pemilik" : "anggota" } : undefined}
        role={role}
      />
      <main>
        <div className="wrap view">{children}</div>
      </main>
      <BottomBar role={role} />
    </div>
  );
}
