import { redirect } from "next/navigation";
import { ServersProvider } from "@/components/providers/ServersProvider";
import { ProvisionBanner } from "@/components/shell/ProvisionBanner";
import { BottomBar } from "@/components/shell/BottomBar";
import { Sidebar } from "@/components/shell/Sidebar";
import { authEnabled, currentUser } from "@/lib/auth";

// Verifikasi sesi sungguhan (HMAC) terjadi di sini, bukan di middleware —
// middleware Edge tidak bisa membaca node:crypto/fs, jadi ia hanya cek keberadaan cookie.
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (authEnabled() && !user) redirect("/login");

  return (
    <ServersProvider role={user?.role ?? "owner"}>
      <div className="app">
        <Sidebar
          me={user ? { name: user.name, role: user.role === "owner" ? "pemilik" : "anggota" } : undefined}
          role={user?.role ?? "owner"}
        />
        <main>
          <div className="wrap view">
            {(user?.role ?? "owner") === "owner" ? <ProvisionBanner /> : null}
            {children}
          </div>
        </main>
      </div>
      <BottomBar role={user?.role ?? "owner"} />
    </ServersProvider>
  );
}
