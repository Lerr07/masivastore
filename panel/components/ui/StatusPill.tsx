// Status selalu warna + kata (DESIGN.md). Tidak ada titik hijau tanpa label.
import { isOn, isStarting, tpsOf } from "@/lib/format";
import type { AgentStatus } from "@/lib/types";

export function StatusPill({ status, error }: { status: AgentStatus | null; error?: string }) {
  const on = isOn(status);
  const tps = tpsOf(status);
  const lag = on && tps !== null && tps < 15;

  if (on && isStarting(status)) {
    return (
      <span className="st lag" title="service aktif, dunia belum selesai dimuat">
        <i aria-hidden="true" />
        starting
      </span>
    );
  }

  if (on) {
    return (
      <span className={lag ? "st lag" : "st on"} title={lag ? `TPS ${tps?.toFixed(1)} — di bawah 15` : undefined}>
        <i aria-hidden="true" />
        {lag ? "hidup, lambat" : "hidup"}
      </span>
    );
  }

  if (error) {
    return (
      <span className="st bad" title={error}>
        <i aria-hidden="true" />
        tak terjangkau
      </span>
    );
  }

  return (
    <span className="st off">
      <i aria-hidden="true" />
      berhenti
    </span>
  );
}
