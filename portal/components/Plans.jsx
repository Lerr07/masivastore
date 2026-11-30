import Link from "next/link";
import { plans, priceLabel } from "@/lib/config";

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
            {p.specs.map(([k, v]) => (
              <li key={k}>
                <span className="tick" aria-hidden="true">✓</span>
                <span><b>{k}</b> · {v}</span>
              </li>
            ))}
          </ul>
          <Link className={`btn${p.hot ? " primary" : ""}`} href={`/cara-order/?paket=${p.id}`}>
            Pilih {p.name}
          </Link>
        </article>
      ))}
    </div>
  );
}
