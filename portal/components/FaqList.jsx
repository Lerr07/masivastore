import { faqs } from "@/lib/config";

export default function FaqList({ limit = 99, openFirst = true }) {
  return (
    <div>
      {faqs.slice(0, limit).map((f, i) => (
        <details key={f.q} open={openFirst && i === 0}>
          <summary>{f.q}</summary>
          <div className="body">{f.a}</div>
        </details>
      ))}
    </div>
  );
}
