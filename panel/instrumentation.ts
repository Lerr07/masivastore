// Dipanggil Next sekali saat proses server naik. Satu-satunya tugas: menyalakan
// worker jadwal. Tidak ada cron/timer lain di node ini, jadi tanpa ini fitur
// schedules hanya jadi tabel yang tak pernah dieksekusi.
export async function register(): Promise<void> {
  // Instrumentation juga jalan di edge runtime compile-step; worker butuh node.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Skema Wings disiapkan sekali di sini supaya migrasi (locations, nests,
  // nodes.location_id, eggs.nest_id) jalan walau belum ada request yang
  // menyentuhnya — halaman admin butuh tabel itu ada sejak awal.
  const { ensureWingsSchema } = await import("./lib/wings-db");
  ensureWingsSchema();
  const { startWorker } = await import("./lib/scheduler");
  startWorker();
}
