// Operasi ke mesin tujuan lewat SSH + `sshpass`, diport dari manager.py.
// Ini satu-satunya bagian yang butuh `child_process`, jadi route-nya wajib Node runtime.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Sumber agent.py. Default: satu-satunya salinan yang ada (panel lama), supaya tidak duplikat. */
const AGENT_SOURCE = process.env.MC_AGENT_SOURCE ?? path.join(process.cwd(), "..", "mc-dash", "agent.py");

const IP_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,80}$/;

export function validHostIp(ip: string): boolean {
  return IP_RE.test(ip);
}

export async function agentSourceBase64(): Promise<string> {
  try {
    const buf = await readFile(/*turbopackIgnore: true*/ AGENT_SOURCE);
    return buf.toString("base64");
  } catch (e) {
    /* Tanpa guard ini ENOENT jadi 500 HTML dan UI menampilkan "respons bukan JSON",
       yang menutupi sebab sebenarnya: env MC_AGENT_SOURCE salah/tidak diset. */
    const code = (e as NodeJS.ErrnoException).code;
    throw new Error(
      code === "ENOENT"
        ? `sumber agent.py tidak ditemukan di ${AGENT_SOURCE} — set MC_AGENT_SOURCE ke agent/agent.py`
        : `gagal membaca ${AGENT_SOURCE}: ${(e as Error).message}`,
    );
  }
}

const INSTALL_SH = `set -eu
export DEBIAN_FRONTEND=noninteractive
if ! command -v python3 >/dev/null 2>&1; then
  (apt-get update -qq && apt-get install -y -qq python3) >/dev/null 2>&1
fi
mkdir -p /opt/mc-agent /opt/mc-servers /opt/minecraft
base64 -d > /opt/mc-agent/agent.py <<'AGENTB64'
__AGENT_B64__
AGENTB64
chmod 755 /opt/mc-agent/agent.py
if [ ! -f /etc/mc-agent.conf ]; then
  TOK=$(od -An -tx1 -N16 /dev/urandom | tr -d ' \\n')
  RPW=$(od -An -tx1 -N12 /dev/urandom | tr -d ' \\n')
  cat > /etc/mc-agent.conf <<CONF
MC_DIR=/opt/minecraft
MC_NAME=$(hostname)
SERVICE=minecraft
PORT=8090
TOKEN=$TOK
RCON_HOST=127.0.0.1
RCON_PORT=25575
RCON_PASS=$RPW
MEM_LIMIT_MB=2048
BACKUP_DIR=/var/backups/minecraft
BACKUP_SCRIPT=/opt/minecraft/backup.sh
LOADER=fabric
CONF
  chmod 600 /etc/mc-agent.conf
fi
cat > /etc/systemd/system/mc-agent.service <<'UNIT'
[Unit]
Description=Minecraft agent (per-host)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 /opt/mc-agent/agent.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable -q mc-agent >/dev/null 2>&1
systemctl restart mc-agent
sleep 2
echo "agent: $(systemctl is-active mc-agent)"
grep -E '^(PORT|TOKEN)=' /etc/mc-agent.conf
`;

export async function installScript(): Promise<string> {
  return INSTALL_SH.replace("__AGENT_B64__", await agentSourceBase64());
}

export async function updateScript(): Promise<string> {
  const b64 = await agentSourceBase64();
  return `set -e
mkdir -p /opt/mc-agent
echo '${b64}' | base64 -d > /opt/mc-agent/agent.py.new
mv /opt/mc-agent/agent.py.new /opt/mc-agent/agent.py
chmod 644 /opt/mc-agent/agent.py
systemctl restart mc-agent
sleep 2
systemctl is-active mc-agent
`;
}

export type SshResult = { code: number; out: string };

/** Port SSH mesin tujuan. Default 22. */
export type SshOpts = { port?: number; timeoutMs?: number };

/**
 * Jalankan skrip bash di mesin tujuan.
 * Non-root memakai `sudo -n`, jadi akunnya harus punya sudo NOPASSWD.
 */
export function sshRun(
  ip: string,
  user: string,
  password: string,
  script: string,
  opts: SshOpts = {},
): Promise<SshResult> {
  const { port = 22, timeoutMs = 300_000 } = opts;
  const remote = user === "root" ? "bash -s" : "sudo -n bash -s";
  const sshArgs = [
    "-p",
    String(port),
    "-o",
    "StrictHostKeyChecking=no",
    "-o",
    "UserKnownHostsFile=/dev/null",
    "-o",
    "ConnectTimeout=8",
    "-o",
    `BatchMode=${password ? "no" : "yes"}`,
    `${user}@${ip}`,
    remote,
  ];

  const cmd = password ? "sshpass" : "ssh";
  const args = password ? ["-e", "ssh", ...sshArgs] : sshArgs;

  return new Promise((resolve) => {
    let out = "";
    let done = false;

    const child = spawn(cmd, args, {
      env: { ...process.env, ...(password ? { SSHPASS: password } : {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const finish = (code: number, extra = "") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out: out + extra });
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(124, "\nSSH timeout");
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      const hint =
        err.code === "ENOENT"
          ? password
            ? "sshpass belum terpasang di mesin dashboard: apt-get install -y sshpass"
            : "perintah ssh tidak ditemukan"
          : `${err.name}: ${err.message}`;
      finish(127, hint);
    });

    child.on("close", (code) => {
      let extra = "";
      if (code !== 0 && /Permission denied/i.test(out)) {
        extra =
          "\n\nSSH menolak login. Untuk root: aktifkan PermitRootLogin yes di /etc/ssh/sshd_config mesin tujuan. " +
          "Atau pakai user lain yang punya sudo NOPASSWD.";
      }
      finish(code ?? 1, extra);
    });

    child.stdin.write(script);
    child.stdin.end();
  });
}

export function confToken(out: string): string {
  for (const line of out.split("\n")) {
    if (line.startsWith("TOKEN=")) return line.split("=")[1].trim();
  }
  return "";
}
