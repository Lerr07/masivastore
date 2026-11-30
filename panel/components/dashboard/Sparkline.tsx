// Sparkline TPS: SVG biasa, tanpa library chart. Matematika diport dari spark() di index.html.
export function Sparkline({ values, w = 186, h = 34 }: { values: number[]; w?: number; h?: number }) {
  // DESIGN.md known ceiling: placeholder sampai ada dua sampel. Label di strip sudah
  // menyebut "mengumpulkan sampel…", jadi di sini cukup garis dasar — bukan teks kedua
  // yang bersaing di sel yang sama.
  if (values.length < 2) {
    return (
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} aria-hidden="true" style={{ display: "block" }}>
        <line x1="0" y1={h - 1} x2={w} y2={h - 1} stroke="var(--line-2)" strokeWidth="1" strokeDasharray="3 3" />
      </svg>
    );
  }

  const max = Math.max(...values);
  const min = Math.min(...values);
  const mid = (max + min) / 2;
  const half = Math.max(1.2, (max - min) / 2);
  const lo = mid - half;
  const hi = mid + half;

  const x = (i: number) => i * (w / Math.max(1, values.length - 1));
  const y = (v: number) => h - ((v - lo) / (hi - lo || 1)) * h;

  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  const last = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
      <path d={area} fill="var(--accent)" opacity="0.1" />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0].toFixed(1)} cy={last[1].toFixed(1)} r="2.4" fill="var(--accent)" />
    </svg>
  );
}
