// Dipanggil Next sekali saat proses server naik. Satu-satunya tugas: menyalakan
// worker jadwal. Tidak ada cron/timer lain di node ini, jadi tanpa ini fitur
// schedules hanya jadi tabel yang tak pernah dieksekusi.
export async function register(): Promise<void> {
  // Instrumentation juga jalan di edge runtime compile-step; worker butuh node.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startWorker } = await import("./lib/scheduler");
  startWorker();
}
