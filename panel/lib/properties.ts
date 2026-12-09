// server.properties: parse → form → tulis balik tanpa membuang baris lain.
//
// ponytail: hanya kunci di PROPS yang tampil sebagai input; sisa baris (komentar,
// kunci lain) disimpan apa adanya. Tambah kunci = tambah satu baris di PROPS.

export type PropKind = "bool" | "int" | "text" | "select";

export type PropSpec = {
  key: string;
  label: string;
  kind: PropKind;
  options?: string[];
  hint?: string;
  min?: number;
  max?: number;
};

/** Urutan = urutan tampil. Kunci di luar daftar tetap utuh di file. */
export const PROPS: PropSpec[] = [
  { key: "motd", label: "MOTD", kind: "text", hint: "Deskripsi server di daftar multiplayer" },
  { key: "max-players", label: "Maks pemain", kind: "int", min: 1, max: 200 },
  { key: "online-mode", label: "Online mode", kind: "bool", hint: "Matikan hanya untuk server crack" },
  { key: "difficulty", label: "Kesulitan", kind: "select", options: ["peaceful", "easy", "normal", "hard"] },
  { key: "gamemode", label: "Mode default", kind: "select", options: ["survival", "creative", "adventure", "spectator"] },
  { key: "pvp", label: "PvP", kind: "bool" },
  { key: "view-distance", label: "View distance", kind: "int", min: 2, max: 32, hint: "Chunk yang dikirim ke pemain" },
  { key: "simulation-distance", label: "Simulation distance", kind: "int", min: 2, max: 32 },
  { key: "spawn-protection", label: "Proteksi spawn (blok)", kind: "int", min: 0, max: 1000 },
  { key: "allow-flight", label: "Izinkan terbang", kind: "bool" },
  { key: "allow-nether", label: "Izinkan Nether", kind: "bool" },
  { key: "white-list", label: "White-list", kind: "bool" },
  { key: "enforce-whitelist", label: "Tegakkan white-list", kind: "bool" },
  { key: "enable-command-block", label: "Command block", kind: "bool" },
  { key: "level-name", label: "Nama dunia", kind: "text" },
];

const BOOL = new Set(["true", "false"]);

export type ParsedProps = { lines: string[]; values: Record<string, string> };

export function parseProps(text: string): ParsedProps {
  const lines = text.split(/\r?\n/);
  const values: Record<string, string> = {};
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    values[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { lines, values };
}

/** Tulis nilai baru: ganti baris kunci yang ada, sisipkan sisanya di akhir. */
export function mergeProps(parsed: ParsedProps, next: Record<string, string>): string {
  const done = new Set<string>();
  const out = parsed.lines.map((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) return raw;
    const i = line.indexOf("=");
    if (i < 1) return raw;
    const key = line.slice(0, i).trim();
    if (!(key in next)) return raw;
    done.add(key);
    return `${key}=${next[key]}`;
  });
  for (const [key, val] of Object.entries(next)) if (!done.has(key)) out.push(`${key}=${val}`);
  // Baris kosong ekor dari split tidak perlu diduplikasi.
  return out.join("\n").replace(/\n+$/, "") + "\n";
}

/** Validasi satu nilai menurut spec; null = tidak sah. */
export function coerce(spec: PropSpec, raw: string): string | null {
  const v = raw.trim();
  if (spec.kind === "bool") return BOOL.has(v) ? v : null;
  if (spec.kind === "int") {
    if (!/^-?\d+$/.test(v)) return null;
    const n = Number(v);
    if (spec.min !== undefined && n < spec.min) return null;
    if (spec.max !== undefined && n > spec.max) return null;
    return String(n);
  }
  if (spec.kind === "select") return spec.options?.includes(v) ? v : null;
  return v;
}
