// Tiga keadaan yang dibedakan tegas oleh DESIGN.md:
// skeleton (muat pertama), empty (ada sebab + langkah berikut), banner (sebut kegagalan + retry).
import type { ReactNode } from "react";

export function SkeletonRows({ rows = 4, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} aria-hidden="true">
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c}>
              <div className="skel" style={{ width: c === 0 ? "70%" : "45%" }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Kerangka kartu katalog (Modrinth/Billing): ikon + dua baris + tombol. */
export function SkeletonCards({ n = 6 }: { n?: number }) {
  return (
    <div className="pad mod-grid" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="mod-card">
          <div className="skel" style={{ width: 28, height: 28, borderRadius: 6, flex: "0 0 auto" }} />
          <div style={{ flex: "1 1 auto", display: "grid", gap: 6 }}>
            <div className="skel" style={{ width: "55%" }} />
            <div className="skel" style={{ width: "90%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Kerangka baris daftar (.list/.row) untuk panel yang memuat berkas/aktivitas. */
export function SkeletonLines({ rows = 4 }: { rows?: number }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="row">
          <div className="nm" style={{ display: "grid", gap: 6 }}>
            <div className="skel" style={{ width: "38%" }} />
            <div className="skel" style={{ width: "62%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="6.5" rx="1.6" />
        <rect x="3" y="13.5" width="18" height="6.5" rx="1.6" />
      </svg>
      <b>{title}</b>
      <p>{message}</p>
      {action}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner" role="alert">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </svg>
      <div>
        {message}
        {onRetry ? (
          <>
            {" "}
            <button type="button" onClick={onRetry}>
              Coba lagi
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
