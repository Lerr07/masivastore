"use client";

// Ikon garis 16px. Satu tempat, bukan string SVG yang tersebar di template literal.

const PATHS: Record<string, string> = {
  dash: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 13h7v7H4z",
  servers: "M3 4h18v6.5H3zM3 13.5h18v6.5H3zM7 7.2h.01M7 16.7h.01",
  mods: "M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 21V11",
  backups: "M4 6h16v4H4zM5.5 10v9h13v-9M10 14h4",
  plus: "M12 5v14M5 12h14",
  agent: "M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  search: "M11 11m-6.2 0a6.2 6.2 0 1 0 12.4 0a6.2 6.2 0 1 0-12.4 0M20 20l-4.2-4.2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-3.3 3.1-6 7-6s7 2.7 7 6",
  cart: "M4 5h2l2.4 10.2A2 2 0 0 0 10.3 17H18M4 5l1.2-2H8M18 17H10.3M9 20h.01M17 20h.01",
  inbox: "M3 13h5l1.5 3h5L16 13h5M3 13l2.6-7.2A2 2 0 0 1 7.5 4.5h9a2 2 0 0 1 1.9 1.3L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  wallet: "M3 7.5A2.5 2.5 0 0 1 5.5 5H18a2 2 0 0 1 2 2v1H5.5M3 7.5V17a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2M20 8v9M16 12.5h.01",
  warn: "M10.7 3.4 2.6 19a2 2 0 0 0 1.8 3h15.2a2 2 0 0 0 1.8-3L13.3 3.4a2 2 0 0 0-2.6 0zM12 9v4.5M12 17.2h.01",
};

export function Icon({ name }: { name: keyof typeof PATHS | string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}
