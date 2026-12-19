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
  menu: "M4 7h16M4 12h16M4 17h16",
  console: "M4 5h16v14H4zM7.5 9.5l2.5 2.5-2.5 2.5M12.5 15h4",
  players: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-2.8 2.7-5 6-5s6 2.2 6 5M16 5.2a3 3 0 0 1 0 5.6M18 20c0-2-.6-3.6-1.7-4.7",
  files: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  sftp: "M4 12h12M12 7l5 5-5 5M20 5v14",
  network: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3z",
  bedrock: "M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM10 18.5h4M9.5 7h5M9.5 10.5h5M9.5 14h3",
  database: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  api: "M8.5 8L4 12l4.5 4M15.5 8L20 12l-4.5 4M13.5 5l-3 14",
  schedule: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5v5l3.2 2",
  version: "M3.5 12 12 3.5 20.5 12 12 20.5zM9.5 9.5h4v5h-4z",
  settings: "M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0M16 4.8v4.4M10 9.8v4.4M18 14.8v4.4",
  activity: "M3.5 12h4l2.5-6 4 12 2.5-6h4",
  danger: "M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 12.5a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6",
  key: "M14.5 4a5.5 5.5 0 1 0-4.4 8.8L4 19v1.5h3V18h1.5v-1.5H10l1.1-1.1A5.5 5.5 0 0 0 14.5 4zM15.5 8h.01",
  copy: "M9 9h10v10H9zM5 15V5h10",
  collapse: "M4 5h16v14H4zM9 5v14",
};

export function Icon({ name }: { name: keyof typeof PATHS | string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}
