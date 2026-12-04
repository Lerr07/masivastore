// Pengetahuan tentang server.properties: grup, label, dan daftar nilai enum.
// Dipisah dari komponen supaya SettingsTab tetap terbaca dan aturan ini bisa diuji sendiri.

export const PROP_GROUP: Record<string, string> = {
  motd: "Umum",
  "level-name": "Umum",
  "level-seed": "Umum",
  "level-type": "Umum",
  "server-port": "Umum",
  "max-players": "Umum",
  "spawn-protection": "Umum",
  "player-idle-timeout": "Umum",
  "enable-status": "Umum",
  "hide-online-players": "Umum",
  "accepts-transfers": "Umum",
  "bug-report-link": "Umum",
  "text-filtering-config": "Umum",

  gamemode: "Permainan",
  "force-gamemode": "Permainan",
  difficulty: "Permainan",
  hardcore: "Permainan",
  pvp: "Permainan",
  "allow-flight": "Permainan",
  "allow-nether": "Permainan",
  "spawn-monsters": "Permainan",
  "spawn-npcs": "Permainan",
  "spawn-animals": "Permainan",
  "generate-structures": "Permainan",
  "max-world-size": "Permainan",
  "initial-enabled-packs": "Permainan",
  "initial-disabled-packs": "Permainan",

  "online-mode": "Akses",
  "white-list": "Akses",
  "enforce-whitelist": "Akses",
  "op-permission-level": "Akses",
  "enable-command-block": "Akses",
  "broadcast-console-to-ops": "Akses",
  "broadcast-rcon-to-ops": "Akses",

  "enable-rcon": "Jaringan",
  "rcon.port": "Jaringan",
  "rcon.password": "Jaringan",
  "enable-query": "Jaringan",
  "query.port": "Jaringan",
  "network-compression-threshold": "Jaringan",
  "rate-limit": "Jaringan",
  "view-distance": "Jaringan",
  "simulation-distance": "Jaringan",
  "entity-broadcast-range-percentage": "Jaringan",

  "max-tick-time": "Kinerja",
  "sync-chunk-writes": "Kinerja",
  "max-chained-neighbor-updates": "Kinerja",
  "use-native-transport": "Kinerja",
  "prevent-proxy-connections": "Kinerja",
  "chat-spam-threshold-seconds": "Kinerja",

  // PowerNukkitX (bedrock) — kunci dari pnx.yml
  "settings.port": "Umum",
  "settings.motd": "Umum",
  "settings.sub-motd": "Umum",
  "settings.maxPlayers": "Umum",
  "settings.defaultLevelName": "Umum",
  "settings.allowList": "Akses",
  "settings.xboxAuth": "Akses",
  "gameplay-settings.gamemode": "Permainan",
  "gameplay-settings.difficulty": "Permainan",
  "gameplay-settings.viewDistance": "Jaringan",
  "gameplay-settings.spawnProtection": "Permainan",
  "gameplay-settings.pvp": "Permainan",
};

export const PROP_ORDER = ["Umum", "Permainan", "Akses", "Jaringan", "Kinerja", "Lanjutan"] as const;

export const PROP_LABEL: Record<string, string> = {
  motd: "MOTD",
  "online-mode": "Online mode (verifikasi akun)",
  "max-players": "Maks pemain",
  gamemode: "Mode permainan",
  difficulty: "Kesulitan",
  pvp: "PvP",
  hardcore: "Hardcore",
  "level-name": "Nama world",
  "level-seed": "Seed",
  "level-type": "Tipe dunia",
  "view-distance": "View distance",
  "simulation-distance": "Simulation distance",
  "white-list": "Whitelist",
  "enforce-whitelist": "Tegakkan whitelist",
  "server-port": "Port",
  "allow-flight": "Izinkan terbang",
  "enable-command-block": "Command block",
  "spawn-monsters": "Monster",
  "spawn-npcs": "NPC",
  "spawn-animals": "Hewan",
  "allow-nether": "Nether",
  "enable-rcon": "RCON",
  "force-gamemode": "Paksa gamemode",
  "enable-status": "Status publik",
  "hide-online-players": "Sembunyikan pemain",
  "spawn-protection": "Spawn protection",
  "player-idle-timeout": "AFK timeout (menit)",
  "op-permission-level": "Level OP",
  "network-compression-threshold": "Kompresi jaringan",
  "entity-broadcast-range-percentage": "Jarak entitas (%)",
  "settings.port": "Port UDP",
  "settings.motd": "MOTD",
  "settings.sub-motd": "Sub-MOTD",
  "settings.maxPlayers": "Maks pemain",
  "settings.defaultLevelName": "Nama dunia",
  "settings.allowList": "Allowlist",
  "settings.xboxAuth": "Xbox auth (online mode)",
  "gameplay-settings.gamemode": "Gamemode",
  "gameplay-settings.difficulty": "Difficulty",
  "gameplay-settings.viewDistance": "View distance",
  "gameplay-settings.spawnProtection": "Spawn protection",
  "gameplay-settings.pvp": "PvP",
};

/** Kunci yang nilainya terbatas: boolean dan enum. Sisanya input teks bebas. */
export const PROP_ENUM: Record<string, string[]> = {
  gamemode: ["survival", "creative", "adventure", "spectator"],
  difficulty: ["peaceful", "easy", "normal", "hard"],
  "level-type": ["minecraft:normal", "minecraft:flat", "minecraft:large_biomes", "minecraft:amplified"],
  "online-mode": ["true", "false"],
  "white-list": ["true", "false"],
  "enforce-whitelist": ["true", "false"],
  pvp: ["true", "false"],
  hardcore: ["true", "false"],
  "allow-flight": ["true", "false"],
  "enable-command-block": ["true", "false"],
  "spawn-monsters": ["true", "false"],
  "spawn-npcs": ["true", "false"],
  "spawn-animals": ["true", "false"],
  "allow-nether": ["true", "false"],
  "enable-rcon": ["true", "false"],
  "force-gamemode": ["true", "false"],
  "enable-status": ["true", "false"],
  "hide-online-players": ["true", "false"],
  "settings.allowList": ["true", "false"],
  "settings.xboxAuth": ["true", "false"],
  "gameplay-settings.gamemode": ["0", "1", "2", "6"],
  "gameplay-settings.difficulty": ["0", "1", "2", "3"],
  "gameplay-settings.pvp": ["true", "false"],
};

/**
 * Kunci yang tak boleh diubah dari panel. Mengubahnya memutus jalur panel <-> agent
 * (port dialokasikan node, RCON dipakai panel untuk konsol & daftar pemain),
 * jadi server jadi tak terkendali. Agent menolak juga di sisi server — ini hanya
 * supaya form tidak menawarkan hal yang pasti gagal.
 */
export const PROP_LOCKED: Record<string, string> = {
  "server-port": "Port dialokasikan node",
  "server-ip": "Harus kosong agar server dengar semua antarmuka",
  "enable-rcon": "Dipakai panel untuk konsol & daftar pemain",
  "rcon.port": "Dipakai panel untuk konsol & daftar pemain",
  "rcon.password": "Dipakai panel untuk konsol & daftar pemain",
  "query.port": "Bisa bentrok dengan server lain di node",
  "settings.port": "Port dialokasikan node",
};

export function groupOf(key: string): string {
  return PROP_GROUP[key] ?? "Lanjutan";
}

export function labelOf(key: string): string {
  return PROP_LABEL[key] ?? key;
}
