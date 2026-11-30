// Primitif tampilan. Semua bentuk visual mengikuti DESIGN.md, bukan selera baru.

import type { ReactNode } from "react";

export function Panel({
  title,
  sub,
  right,
  children,
  bare = false,
}: {
  title?: string;
  sub?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  bare?: boolean;
}) {
  return (
    <section className="panel">
      {title ? (
        <div className="ph2">
          <h2>{title}</h2>
          {sub ? <span className="s">{sub}</span> : null}
          {right ? <div className="right">{right}</div> : null}
        </div>
      ) : null}
      {bare ? children : <div>{children}</div>}
    </section>
  );
}
