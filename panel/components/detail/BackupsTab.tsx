"use client";

// Tab Backup di halaman detail: panel pakai-ulang yang sama dengan halaman Backups.

import { BackupsPanel } from "@/components/backups/BackupsPanel";
import type { ServerRow } from "@/lib/types";

export function BackupsTab({ row }: { row: ServerRow }) {
  return <BackupsPanel row={row} />;
}
