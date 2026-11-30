import { redirect } from "next/navigation";
import { authEnabled, currentUser } from "@/lib/auth";

// Route yang menyentuh mesin, bukan satu server: provisioning, agent/Node, mod global,
// backup lintas server. Member tidak boleh masuk sama sekali — redirect di server,
// jadi mengetik URL langsung pun tidak menembus.
export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (authEnabled() && (!user || user.role !== "owner")) redirect("/");
  return <>{children}</>;
}
