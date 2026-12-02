import Link from "next/link";
import { plans, priceLabel } from "@/lib/config";

const ICONS = {
  RAM: <svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="1.5" /><path d="M7 17v2M12 17v2M17 17v2M7 10h2M11 10h2M15 10h2" /></svg>,
  CPU: <svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9.5 9.5h5v5h-5zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></svg>,
  Disk: <svg viewBox="0 0 24 24"><ellipse cx="12" cy="6.5" rx="7" ry="2.5" /><path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></svg>,
  Slot: <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 5.5a2.8 2.8 0 0 1 0 5.4M17 14c2.4.4 4 2.3 4 5" /></svg>,
};

function SpecRow({ k, v }) {
  return (
    <li>
      <span className="tick" aria-hidden="true">
        {ICONS[k] ?? <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
      </span>
      <span><b>{k}</b> · {v}</span>
    </li>
  );
}

export default function Plans() {
  return (
    <div className="grid-3">
      {plans.map((p) => (
        <article key={p.id} className={`plan${p.hot ? " hot" : ""}`}>
          <div className="top">
            <h3>{p.name}</h3>
            {p.hot ? <span className="tag">paling pas</span> : null}
          </div>
          <div className="price">{priceLabel(p)}</div>
          <ul>
            {p.specs.map(([k, v]) => <SpecRow key={k} k={k} v={v} />)}
          </ul>
          <Link className={`btn${p.hot ? " primary" : ""}`} href={`/cara-order/?paket=${p.id}`}>
            Pilih {p.name}
          </Link>
        </article>
      ))}
    </div>
  );
}
