// Jembatan panel → Wings (Pterodactyl daemon).
//
// Wings adalah daemon Go yang mengelola server sebagai container Docker. Ia
// TIDAK menyimpan state: setiap kali boot dan setiap kali start, ia menarik
// konfigurasi dari panel lewat /api/remote/*. Jadi panel ini adalah sumber
// kebenaran, dan file ini yang menerjemahkan baris SQLite → bentuk yang Wings
// mau baca.
//
// Dua arah auth, keduanya dari satu string token node:
//   1. Wings → panel : header `Authorization: Bearer <token_id>.<token>`
//   2. panel → Wings : header `Authorization: Bearer <token>`
//   3. browser → Wings (console WS): JWT HS256, kunci = <token>

import { createHmac } from "node:crypto";

// ---------- tipe egg (PTDL_v2 / Pterodactyl) ----------

export type EggVariable = {
  name: string;
  description?: string;
  env_variable: string;
  default_value: string;
  user_viewable?: boolean;
  user_editable?: boolean;
  rules?: string;
};

export type EggConfigFile = {
  parser: string;
  find: Record<string, string | Record<string, string>>;
};

export type Egg = {
  name: string;
  description?: string;
  docker_images: Record<string, string>;
  startup: string;
  config: {
    files?: string | Record<string, EggConfigFile>;
    startup?: string | { done?: string | string[]; strip_ansi?: boolean };
    stop?: string;
  };
  scripts?: { installation?: { script?: string; container?: string; entrypoint?: string } };
  variables?: EggVariable[];
  file_denylist?: string[];
};

/** Egg yang sudah tersimpan: baris DB + JSON aslinya. */
export type EggRecord = {
  id: number;
  uuid: string;
  name: string;
  /** Nest pemilik egg; NULL = belum dimasukkan ke nest mana pun. */
  nest_id: number | null;
  json: Egg;
};

/** Server yang hidup di Wings. Semua kolom di sini yang dibaca buildSettings(). */
export type WingsServer = {
  uuid: string;
  name: string;
  description: string | null;
  egg: EggRecord;
  suspended: boolean;
  memory_mb: number;
  swap_mb: number;
  disk_mb: number;
  cpu_percent: number;
  io_weight: number;
  allocation_ip: string;
  allocation_port: number;
  /**
   * Port yang diketik pemain bila node di balik NAT (router meneruskan
   * public_port → allocation_port). NULL = sama dengan allocation_port.
   */
  public_port: number | null;
  /** Node yang menjalankan server ini; NULL = node lokal (id 1). */
  node_id: number | null;
  /** Label subdomain server; NULL = tanpa domain. */
  domain: string | null;
  /** id user pemilik (member). NULL = milik admin, tak tampil ke klien. */
  owner_id: number | null;
  extra_ports: number[];
  env: Record<string, string>;
  image: string;
  startup: string | null;
  status: string | null;
  /** Waktu install terakhir menurut Wings; berubah = script install selesai. */
  installed_at: string | null;
  /** true = lewati install script egg (dipakai saat migrasi data lama). */
  skip_install: boolean;
  /** installing | installing-geyser | configuring | starting | running | failed | null */
  provision_status: string | null;
  provision_error: string | null;
  /** true = server dipesan dengan Bedrock/HP (Geyser + Floodgate). */
  geyser: boolean;
};

// ---------- helper ----------

/** Egg menyimpan `files`/`startup` sebagai string JSON (kuirk Pterodactyl). */
export function eggJsonField<T>(v: string | T | undefined, fallback: T): T {
  if (v == null) return fallback;
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

/**
 * Ganti {{VAR}} di startup command. Pterodactyl menyimpan startup yang SUDAH
 * dirender, jadi Wings tidak pernah melihat placeholder — kita yang render.
 * Selain variabel egg, egg memakai {{server.build.default.port}} dan
 * {{server.build.memory}} yang berasal dari alokasi, bukan env.
 */
export function renderStartup(
  template: string,
  srv: Pick<WingsServer, "env" | "allocation_ip" | "allocation_port" | "memory_mb">,
): string {
  const builtins: Record<string, string> = {
    "server.build.default.ip": srv.allocation_ip,
    "server.build.default.port": String(srv.allocation_port),
    "server.build.memory": String(srv.memory_mb),
    "server.build.env.SERVER_MEMORY": String(srv.memory_mb),
    "server.build.env.SERVER_IP": srv.allocation_ip,
    "server.build.env.SERVER_PORT": String(srv.allocation_port),
  };
  return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, key: string) => {
    if (key in builtins) return builtins[key];
    if (key in srv.env) return srv.env[key];
    return whole;
  });
}

/** Env yang dikirim ke container: variabel egg + 3 variabel bawaan panel. */
export function buildEnv(srv: WingsServer): Record<string, string> {
  const env: Record<string, string> = {};
  for (const v of srv.egg.json.variables ?? []) {
    env[v.env_variable] = v.default_value ?? "";
  }
  Object.assign(env, srv.env);
  env.STARTUP = srv.startup ? renderStartup(srv.startup, srv) : renderStartup(srv.egg.json.startup, srv);
  env.P_SERVER_UUID = srv.uuid;
  env.P_SERVER_LOCATION = "masivastore";
  env.SERVER_MEMORY = String(srv.memory_mb);
  env.SERVER_IP = srv.allocation_ip;
  env.SERVER_PORT = String(srv.allocation_port);
  return env;
}

/**
 * `process_configuration` — bagian yang memberi tahu Wings kapan server
 * dianggap selesai boot, cara menghentikannya, dan file config mana yang
 * ditulis ulang saat start (mis. server-port di server.properties).
 */
export function buildProcessConfiguration(srv: WingsServer) {
  const egg = srv.egg.json;
  const startupCfg = eggJsonField<{ done?: string | string[]; strip_ansi?: boolean }>(egg.config?.startup, {});
  const done = startupCfg.done == null ? [] : Array.isArray(startupCfg.done) ? startupCfg.done : [startupCfg.done];
  const stopRaw = egg.config?.stop ?? "stop";

  const files = eggJsonField<Record<string, EggConfigFile>>(egg.config?.files, {});
  const configs = Object.entries(files).map(([file, data]) => {
    const replace: Array<{ match: string; if_value?: string; replace_with: string }> = [];
    for (const [match, target] of Object.entries(data.find ?? {})) {
      if (target && typeof target === "object") {
        for (const [ifValue, replaceWith] of Object.entries(target)) {
          replace.push({ match, if_value: ifValue, replace_with: renderStartup(String(replaceWith), srv) });
        }
      } else {
        replace.push({ match, replace_with: renderStartup(String(target), srv) });
      }
    }
    return { file, parser: data.parser, replace };
  });

  return {
    startup: { done, user_interaction: [], strip_ansi: startupCfg.strip_ansi ?? false },
    stop: stopRaw.startsWith("^")
      ? { type: "signal", value: stopRaw.slice(1).toUpperCase() }
      : { type: "command", value: stopRaw },
    configs,
  };
}

/** `settings` — inti konfigurasi server yang Wings baca tiap start. */
export function buildSettings(srv: WingsServer) {
  return {
    uuid: srv.uuid,
    meta: { name: srv.name, description: srv.description ?? "" },
    suspended: srv.suspended,
    invocation: srv.startup ? renderStartup(srv.startup, srv) : renderStartup(srv.egg.json.startup, srv),
    skip_egg_scripts: srv.skip_install,
    environment: buildEnv(srv),
    labels: {},
    allocations: {
      force_outgoing_ip: false,
      default: { ip: srv.allocation_ip, port: srv.allocation_port },
      mappings: { [srv.allocation_ip]: [srv.allocation_port, ...srv.extra_ports] },
    },
    build: {
      memory_limit: srv.memory_mb,
      swap: srv.swap_mb,
      io_weight: srv.io_weight,
      cpu_limit: srv.cpu_percent,
      disk_space: srv.disk_mb,
      threads: "",
      oom_disabled: false,
    },
    crash_detection_enabled: true,
    mounts: [],
    egg: { id: srv.egg.uuid, file_denylist: srv.egg.json.file_denylist ?? [] },
    container: { image: srv.image, oom_disabled: false, requires_rebuild: false },
  };
}

/** `GET /api/remote/servers/{uuid}/install` */
export function buildInstallScript(srv: WingsServer) {
  const inst = srv.egg.json.scripts?.installation;
  return {
    container_image: inst?.container || srv.image,
    entrypoint: inst?.entrypoint || "bash",
    script: inst?.script || "",
  };
}

// ---------- auth ----------

/** Validasi header `Bearer <token_id>.<token>` dari Wings. */
export function verifyNodeAuth(header: string | null, tokenId: string, token: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const got = header.slice(7).trim();
  const want = `${tokenId}.${token}`;
  // Bandingkan konstan-waktu tanpa dependensi: XOR semua byte.
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

/** Header yang dipakai panel saat memanggil Wings. */
export function wingsAuthHeader(token: string): string {
  return `Bearer ${token}`;
}

// ---------- JWT untuk console WebSocket ----------

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * JWT yang ditanam di URL console Wings. Wings memverifikasi HS256 dengan kunci
 * = token node mentah, lalu mengecek `exp` dan apakah `iat` sesudah boot time-nya.
 * `jti` = md5(user|server) di Pterodactyl; kita pakai string stabil yang sama
 * supaya "cabut akses" bisa bekerja.
 */
export function signWingsJwt(
  token: string,
  claims: {
    serverUuid: string;
    userUuid: string;
    permissions: string[];
    scope?: string;
    ttlSeconds?: number;
  },
): string {
  const now = Math.floor(Date.now() / 1000);
  const ttl = claims.ttlSeconds ?? 600;
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    sub: claims.userUuid,
    iat: now,
    exp: now + ttl,
    jti: `${claims.serverUuid}:${claims.userUuid}`,
    scope: claims.scope ?? "websocket",
    user_uuid: claims.userUuid,
    server_uuid: claims.serverUuid,
    permissions: claims.permissions,
  };
  const head = b64url(JSON.stringify(header));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", token).update(`${head}.${body}`).digest();
  return `${head}.${body}.${b64url(sig)}`;
}
