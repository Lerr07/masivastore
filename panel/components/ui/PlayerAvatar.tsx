// Avatar pemain: huruf awal + warna turunan nama.
// Menggantikan <img src="https://mc-heads.net/..."> di index.html yang melanggar
// aturan "no external CDN (offline LAN)" — dan mengirim nama pemain ke pihak ketiga.

export function hashHue(name: string): number {
  let h = 7;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function PlayerAvatar({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <span
      className="skin"
      style={{ ["--s" as string]: `${size}px`, ["--h" as string]: String(hashHue(name)) }}
      aria-hidden="true"
    >
      <b>{name.slice(0, 1).toUpperCase()}</b>
    </span>
  );
}
