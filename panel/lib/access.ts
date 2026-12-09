// Satu tempat untuk aturan "siapa boleh apa".
//
// owner  = admin panel: semua server, semua pengaturan node/egg/user.
// member = klien: HANYA server dengan owner_id == dirinya, dan hanya
//          operasi harian (konsol, files, mods, backup, power). Mengubah
//          alokasi/RAM/startup, hapus server, restore backup, atur node,
//          impor egg = admin saja.

// Di luar itu ada grants: akses tambahan per server untuk user lain.
//   operator = boleh semua operasi harian
//   viewer   = hanya baca (daftar file, konsol, activity)

import type { Session } from "./auth";
import type { WingsServer } from "./wings";
import { dbListGrants } from "./db";

export const isOwner = (me: Session | null | undefined): boolean => me?.role === "owner";

export type GrantRole = "operator" | "viewer";

/** Peran grant user ini pada server itu, kalau ada. */
export function grantRole(me: Session | null | undefined, serverId: string): GrantRole | null {
  if (!me) return null;
  const g = dbListGrants(me.uid).find((r) => r.server_id === serverId);
  return (g?.role as GrantRole | undefined) ?? null;
}

/** Boleh melihat & memakai server ini? */
export function canAccess(me: Session | null | undefined, srv: Pick<WingsServer, "owner_id" | "uuid">): boolean {
  if (!me) return false;
  if (isOwner(me)) return true;
  if (srv.owner_id != null && srv.owner_id === me.uid) return true;
  return grantRole(me, srv.uuid) !== null;
}

/** Boleh mengubah (bukan sekadar melihat)? viewer hanya baca. */
export function canWrite(me: Session | null | undefined, srv: Pick<WingsServer, "owner_id" | "uuid">): boolean {
  if (!me) return false;
  if (isOwner(me)) return true;
  if (srv.owner_id != null && srv.owner_id === me.uid) return true;
  return grantRole(me, srv.uuid) === "operator";
}
