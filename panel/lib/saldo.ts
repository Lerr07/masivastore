// Saldo: klien mengisi saldo (top-up disetujui admin), lalu pesanan dipotong otomatis
// dari saldo dan server langsung dibuat — tanpa payment gateway.
// Semua perubahan uang tercatat di tabel `balance_ledger` supaya bisa diaudit.

import { dbDeductBalance, dbAddBalance } from "./db";

export type MoneyMove = { ok: boolean; balance?: number; error?: string };

/** Potong saldo untuk pesanan. Gagal (bukan melempar) bila saldo kurang. */
export function chargeBalance(userId: number, amount: number, ref: string): MoneyMove {
  if (amount <= 0) return { ok: false, error: "nominal tidak valid" };
  const res = dbDeductBalance(userId, amount, ref);
  if (!res.ok) return { ok: false, error: "saldo tidak cukup — ajukan top-up dulu" };
  return { ok: true, balance: res.balance };
}

/** Kembalikan saldo bila provisioning gagal setelah dipotong. */
export function refundBalance(userId: number, amount: number, ref: string): void {
  if (amount <= 0) return;
  dbAddBalance(userId, amount, `refund:${ref}`);
}

export function formatRupiah(n: number): string {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}
