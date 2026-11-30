"use client";

// Tab Mods di halaman detail: panel pakai-ulang yang sama dengan halaman Mods/Plugins.

import { ModsPanel } from "@/components/mods/ModsPanel";
import type { ServerRow } from "@/lib/types";

export function ModsTab({ row }: { row: ServerRow }) {
  return <ModsPanel row={row} />;
}
