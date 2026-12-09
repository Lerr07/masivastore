// Satu tempat untuk aturan "siapa boleh apa".
//
// owner  = admin panel: semua server, semua pengaturan node/egg/user.
// member = klien: HANYA server dengan owner_id == dirinya, dan hanya
//          operasi harian (konsol, files, mods, backup, power). Mengubah
//          alokasi/RAM/startup, hapus server, restore backup, atur node,
//          impor egg = admin saja.

import type { Session } from "./auth";
import type { WingsServer } from "./wings";

export const isOwner = (me: Session | null | undefined): boolean => me?.role === "owner";

/** Boleh melihat & memakai server ini? */
export function canAccess(me: Session | null | undefined, srv: Pick<WingsServer, "owner_id">): boolean {
  if (!me) return false;
  if (isOwner(me)) return true;
  return srv.owner_id != null && srv.owner_id === me.uid;
}
