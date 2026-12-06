// Bentuk data yang benar-benar dikirim agent.py — bukan tebakan.
// Sumber: agent.py sample(), metrics(), resources(), backups(), prov_progress().

export type Player = string;

/** GET /status (sample()) */
export type AgentStatus = {
  slug?: string;
  name?: string;
  service?: string; // "active" | "inactive" | "failed" | "unknown"
  ready?: boolean; // dunia selesai dimuat (log "Done (")
  host?: string;
  port?: number | string;
  /** Port akses publik (NAT/port-forward); beda dari port listen bila ada. */
  public_port?: number;
  players?: Player[];
  max_players?: number;
  tps?: number[];
  cpu?: number | null;
  mem_used?: number | null;
  mem_limit?: number | null;
  mem_pct?: number | null;
  mc_version?: string;
  loader?: string;
  motd?: string;
  since?: string;
  load?: string;
  uptime?: number | string;
  disk_used?: number;
  disk_total?: number;
  net_in?: number;
  net_out?: number;
  world_mb?: string | number;
  mods?: string[];
  rcon?: boolean;
  rcon_err?: string;
  online_mode?: boolean;
  log?: string[];
  [key: string]: unknown;
};

/** GET /metrics — subset 1 detik, tanpa log/mods/systemctl di jalur panas */
export type Metrics = {
  ts?: number;
  service?: string;
  ready?: boolean; // dunia selesai dimuat (log "Done (")
  cpu?: number | null;
  mem_used?: number | null;
  mem_limit?: number | null;
  mem_pct?: number | null;
  tps?: number[] | null;
  players?: Player[];
};

/** Satu baris di servers.json / hosts.json */
export type ServerRecord = {
  id: string;
  name: string;
  url: string;
  host: string;
  token: string;
  tags?: string[];
  /** Job provisioning yang sedang memasang server ini; NULL = selesai. */
  install_job?: number | null;
  /** Alamat khusus (mis. play.domainmu.my.id); kosong = pakai host:port. */
  domain?: string;
  /** Port listen di node yang dialokasikan untuk server ini. */
  port?: number;
  /** Port akses publik (NAT); sama dengan port bila node tanpa pasangan. */
  public_port?: number;
};

/** Kapasitas fisik satu node + jatah yang sudah dipakai (dari GET /node agent). */
export type NodeCapacity = {
  cores: number;
  mem_mb: number;
  load1: number | null;
  disk_gb_total: number;
  disk_gb_used: number;
  disk_gb_free: number;
  /** 100% = 1 core. Negatif = overcommit CPU, bukan error. */
  alloc_cpu_pct: number;
  alloc_mem_mb: number;
  free_cpu_pct: number;
  free_mem_mb: number;
  services: Array<{ unit: string; cpu_pct: number | null; mem_mb: number | null }>;
};

/** Node = satu mesin dengan base agent :8090 + server yang berjalan di sana. */
export type HostRecord = {
  host: string;
  url: string;
  token: string;
  /** Domain dasar node; dipakai sebagai default domain server baru di node ini. */
  domain?: string;
  /** Daftar port yang ditawarkan wizard untuk server baru di node ini. */
  ports?: number[];
  /** Pasangan [listen, publik] (NAT); kosong = listen=publik. */
  port_pairs?: Array<[number, number]>;
};

export type NodeView = {
  host: string;
  agentUp: boolean;
  /** Domain dasar node (default domain server baru di node ini). */
  domain?: string;
  /** Daftar port yang ditawarkan wizard. */
  ports?: number[];
  /** Pasangan [listen, publik] (NAT); kosong = listen=publik. */
  port_pairs?: Array<[number, number]>;
  /** Tidak ada = agent versi lama (belum punya /node) atau gagal baca. */
  capacity?: NodeCapacity;
  capacityError?: string;
  servers: Array<{ id: string; name: string; port: string | number; service?: string }>;
};

/** ServerRecord TANPA token: satu-satunya bentuk yang boleh sampai ke browser. */
export type PublicServer = Omit<ServerRecord, "token">;

/** Baris tabel: registry + hasil polling agent */
export type ServerRow = PublicServer & {
  status: AgentStatus | null;
  error?: string;
  /** Sedang dipasang: progres dibaca dari job provisioning, bukan agent. */
  installing?: { pct: number; phase: string } | null;
};

export type BackupItem = { name: string; mb: number; mtime: string };
