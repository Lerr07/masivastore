#!/usr/bin/env python3
"""MC agent — pengganti agent.py panel lama. Stdlib saja.

Satu proses = satu server (satu folder MC_DIR + satu systemd unit + satu port agent).
Instance tambahan dijalankan dengan --conf lain; dipakai /provision untuk melahirkan
server baru tanpa menyentuh agent yang sudah ada.

Protokol: HTTP + header `X-Agent-Token`. Semua path kecuali /health butuh token.
Bentuk data mengikuti lib/types.ts panel (AgentStatus, Metrics, NodeCapacity).
"""

from __future__ import annotations

import base64
import http.client
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tarfile
import threading
import time
from datetime import datetime, timedelta, timezone
import urllib.parse
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DEFAULT_CONF = os.environ.get("MC_AGENT_CONF", "/etc/mc-agent.conf")
UA = "Mozilla/5.0 (X11; Linux x86_64) mc-agent/2.0"
TIMEOUT = 20

CONF: dict[str, str] = {}
LOCK = threading.Lock()
PROGRESS: dict[str, object] = {"pct": 0, "phase": "idle", "failed": False, "ts": 0.0}
CPU_LAST: dict[str, tuple[float, float]] = {}

PERF_MODS = ["lithium", "ferrite-core", "krypton", "c2me-fabric", "vmp-fabric"]
PERF_PLUGINS = ["spark", "chunky"]
PLUGIN_LOADERS = {"paper", "purpur", "spigot", "bukkit"}

# Bedrock Dedicated Server (BDS resmi Mojang): binari native, tanpa Java.
# Konfigurasinya server.properties (kunci khas BDS) dan port UDP 19132.
BEDROCK_DEFAULT_PORT = 19132
BEDROCK_FALLBACK_VERSION = "1.21.100.20"
BEDROCK_URL = "https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-{v}.zip"
# Kunci yang boleh diubah dari panel. `server-port` tidak termasuk: dialokasikan node.
BEDROCK_EDITABLE = [
    ("motd", "MOTD"),
    ("max-players", "Maks pemain"),
    ("level-name", "Nama dunia"),
    ("allow-list", "Allowlist (true/false)"),
    ("online-mode", "Xbox auth / online-mode (true/false)"),
    ("gamemode", "Gamemode (survival/creative/adventure/spectator)"),
    ("difficulty", "Difficulty (peaceful/easy/normal/hard)"),
    ("view-distance", "View distance"),
    ("tick-distance", "Tick distance"),
    ("pvp", "PVP (true/false)"),
]


# ---------------------------------------------------------------- conf & util


def load_conf(path: str = DEFAULT_CONF) -> dict[str, str]:
    conf: dict[str, str] = {}
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                conf[key.strip()] = value.strip()
    except FileNotFoundError:
        pass
    except OSError as exc:
        print(f"conf tidak terbaca: {exc}", file=sys.stderr)
    return conf


def conf(key: str, default: str = "") -> str:
    return CONF.get(key, default)


def mc_dir() -> Path:
    return Path(conf("MC_DIR", "/opt/minecraft"))


def service() -> str:
    return conf("SERVICE", "minecraft")


def backup_dir() -> Path:
    return Path(conf("BACKUP_DIR", "/var/backups/minecraft"))


def agent_port() -> int:
    return int(conf("PORT", "8090") or 8090)


def loader() -> str:
    return (conf("LOADER", "fabric") or "fabric").lower()


def mods_dir() -> Path:
    return mc_dir() / ("plugins" if loader() in PLUGIN_LOADERS | {"bedrock"} else "mods")


def run(cmd: list[str] | str, timeout: int = TIMEOUT, cwd: str | None = None) -> tuple[int, str]:
    shell = isinstance(cmd, str)
    try:
        proc = subprocess.run(cmd, shell=shell, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout or "") + (proc.stderr or "")
    except subprocess.TimeoutExpired:
        return 124, "timeout"
    except FileNotFoundError as exc:
        return 127, str(exc)


def svc_active() -> str:
    code, out = run(["systemctl", "is-active", service()], timeout=8)
    state = out.strip().splitlines()[0] if out.strip() else ""
    return state or ("active" if code == 0 else "unknown")


def svc_since() -> str:
    _, out = run(["systemctl", "show", "-p", "ActiveEnterTimestamp", "--value", service()], timeout=8)
    raw = out.strip()
    # Panel menampilkan waktu lokal klien; agent kirim UTC, format WIB (GMT+7).
    try:
        dt = datetime.strptime(raw, "%a %Y-%m-%d %H:%M:%S %Z").replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone(timedelta(hours=7))).strftime("%a %Y-%m-%d %H:%M:%S")
    except ValueError:
        return raw


def svc_pid(name: str | None = None) -> int | None:
    _, out = run(["systemctl", "show", "-p", "MainPID", "--value", name or service()], timeout=8)
    try:
        pid = int(out.strip())
    except ValueError:
        return None
    return pid if pid > 0 else None


def java_bin() -> str:
    for cand in ("/opt/java/bin/java", "/usr/bin/java"):
        if os.path.exists(cand):
            return cand
    return "java"


def read_props() -> dict[str, str]:
    props: dict[str, str] = {}
    path = mc_dir() / "server.properties"
    if not path.exists():
        return props
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = value.strip()
    return props


def write_props(changes: dict[str, str]) -> None:
    path = mc_dir() / "server.properties"
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines() if path.exists() else []
    seen: set[str] = set()
    out: list[str] = []
    for line in lines:
        if "=" in line and not line.lstrip().startswith("#"):
            key = line.split("=", 1)[0].strip()
            if key in changes:
                out.append(f"{key}={changes[key]}")
                seen.add(key)
                continue
        out.append(line)
    for key, value in changes.items():
        if key not in seen:
            out.append(f"{key}={value}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(out) + "\n", encoding="utf-8")


def read_log(lines: int = 120) -> list[str]:
    # BDS menulis ke stdout, bukan logs/latest.log seperti Java. Kalau latest.log
    # tidak ada, baca jurnal unit supaya status/ready/error tetap terisi.
    path = mc_dir() / "logs" / "latest.log"
    if not path.exists():
        try:
            out = subprocess.run(
                ["journalctl", "-u", service(), "-n", str(lines), "--no-pager", "-o", "cat"],
                capture_output=True, text=True, timeout=15,
            )
            return [ln.rstrip() for ln in out.stdout.splitlines() if ln.strip()]
        except (OSError, subprocess.SubprocessError):
            return []
    try:
        data = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return [line.rstrip() for line in data[-lines:]]


def world_ready() -> bool:
    """Dunia selesai dimuat. Java menulis 'Done ('; BDS menulis 'Server started'."""
    return any(re.search(r"Done \(|Server started", ln) for ln in read_log())


def proc_stats(pid: int | None) -> tuple[float | None, int | None]:
    """(cpu_pct, mem_used_mb) untuk satu pid. cpu None pada sampel pertama."""
    if not pid or not os.path.exists(f"/proc/{pid}"):
        return None, None
    try:
        stat = Path(f"/proc/{pid}/stat").read_text().split()
        ticks = float(stat[13]) + float(stat[14])
        now = time.time()
        hz = os.sysconf("SC_CLK_TCK")
        cpu = None
        prev = CPU_LAST.get(str(pid))
        if prev:
            dt = now - prev[0]
            if dt > 0.2:
                cpu = round((ticks - prev[1]) / hz / dt * 100, 1)
        CPU_LAST[str(pid)] = (now, ticks)
        mem_kb = 0
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith("VmRSS:"):
                mem_kb = int(line.split()[1])
                break
        return cpu, round(mem_kb / 1024)
    except (OSError, ValueError, IndexError):
        return None, None


def dir_mb(path: Path) -> float:
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
            except OSError:
                pass
    return round(total / 1_048_576, 2)


def unit_path(name: str | None = None) -> Path:
    return Path("/etc/systemd/system") / f"{name or service()}.service"


def unit_text(name: str | None = None) -> str:
    try:
        return unit_path(name).read_text(encoding="utf-8")
    except OSError:
        return ""


def unit_write(name: str, text: str) -> None:
    unit_path(name).write_text(text, encoding="utf-8")
    run(["systemctl", "daemon-reload"], timeout=30)


def unit_exec(text: str) -> str:
    for line in text.splitlines():
        if line.startswith("ExecStart="):
            return line.split("=", 1)[1].strip()
    return ""


def unit_mem_mb(text: str) -> int | None:
    match = re.search(r"^MemoryMax=(\d+)M", text, re.M)
    return int(match.group(1)) if match else None


def unit_workdir(name: str) -> str | None:
    match = re.search(r"^WorkingDirectory=(.+)$", unit_text(name), re.M)
    return match.group(1).strip() if match else None


def unit_cpu_pct(text: str) -> int | None:
    match = re.search(r"^CPUQuota=(\d+)%", text, re.M)
    return int(match.group(1)) if match else None


def jvm_heap_mb(exec_line: str) -> tuple[int | None, int | None]:
    def to_mb(m: re.Match[str] | None) -> int | None:
        if not m:
            return None
        value = int(m.group(1))
        return value * 1024 if m.group(2).lower() == "g" else value

    return (
        to_mb(re.search(r"-Xms(\d+)([MmGg])", exec_line)),
        to_mb(re.search(r"-Xmx(\d+)([MmGg])", exec_line)),
    )


def safe_join(root: Path, rel: str) -> Path:
    target = (root / rel.lstrip("/")).resolve()
    root_r = root.resolve()
    if target != root_r and root_r not in target.parents:
        raise ValueError("path di luar folder server")
    return target


def write_file_atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


# ------------------------------------------------------------------- RCON


class RconError(RuntimeError):
    pass


def _rcon_packet(pid: int, ptype: int, body: str) -> bytes:
    payload = struct.pack("<ii", pid, ptype) + body.encode("utf-8") + b"\x00\x00"
    return struct.pack("<i", len(payload)) + payload


def _rcon_recv(sock: socket.socket) -> tuple[int, int, str]:
    raw = sock.recv(4)
    if len(raw) < 4:
        raise RconError("koneksi RCON tertutup")
    (length,) = struct.unpack("<i", raw)
    data = b""
    while len(data) < length:
        chunk = sock.recv(length - len(data))
        if not chunk:
            break
        data += chunk
    pid, ptype = struct.unpack("<ii", data[:8])
    return pid, ptype, data[8:-2].decode("utf-8", "replace")


# Satu koneksi RCON dipakai ulang. Sebelumnya tiap poll status buka-tutup
# koneksi baru, dan Minecraft menulis 2 baris log INFO per koneksi sehingga
# konsol penuh "Thread RCON Client ... started/shutting down".
_RCON: dict[tuple[str, int], socket.socket] = {}
_RCON_LOCK = threading.Lock()


def _rcon_drop(key: tuple[str, int]) -> None:
    sock = _RCON.pop(key, None)
    if sock is not None:
        try:
            sock.close()
        except OSError:
            pass


def rcon(cmd: str, timeout: float = 6.0) -> str:
    host = conf("RCON_HOST", "127.0.0.1")
    port = int(conf("RCON_PORT", "25575") or 25575)
    password = conf("RCON_PASS", "")
    if not password:
        raise RconError("RCON_PASS belum diisi di conf")
    key = (host, port)

    # Satu socket tak bisa dipakai dua thread sekaligus; batasi seluruh
    # kirim-terima, bukan cuma pembuatan koneksi.
    with _RCON_LOCK:
        for attempt in (1, 2):
            fresh = key not in _RCON
            sock = _RCON.get(key)
            try:
                if sock is None:
                    sock = socket.create_connection((host, port), timeout=timeout)
                    sock.settimeout(timeout)
                    sock.sendall(_rcon_packet(1, 3, password))
                    pid, _ptype, _body = _rcon_recv(sock)
                    if pid == -1:
                        sock.close()
                        raise RconError("password RCON salah")
                    _RCON[key] = sock
                sock.sendall(_rcon_packet(2, 2, cmd))
                _pid, _ptype, body = _rcon_recv(sock)
                return body
            except (OSError, RconError, struct.error):
                _rcon_drop(key)
                # Koneksi lama bisa mati karena server restart; ulangi sekali
                # dengan koneksi baru. Kegagalan kedua berarti server memang mati.
                if fresh or attempt == 2:
                    raise
    raise RconError("RCON gagal")


# BDS 1.26.x tidak punya RCON sama sekali (key `rcon.*` dibuang; tidak ada
# listener 25575). Konsol dijalankan lewat stdin proses — mekanisme yang sama
# dipakai Pterodactyl untuk Bedrock. FIFO dibuat sekali per server.
STDIN_LOCK = threading.Lock()


def stdin_fifo() -> Path:
    return Path(conf("MC_STDIN", "/run/mc-agent/console.sock"))


def stdin_open() -> None:
    fifo = stdin_fifo()
    if fifo.exists():
        return
    with STDIN_LOCK:
        if fifo.exists():
            return
        fifo.parent.mkdir(parents=True, exist_ok=True)
        if os.name == "posix":
            os.mkfifo(fifo, 0o600)
            return
        # Windows (test lokal): tidak ada FIFO; berkas penanda cukup untuk
        # memeriksa alur tanpa membangun unit systemd.
        fifo.touch()


def console_send(cmd: str) -> str:
    """Kirim satu perintah ke stdin BDS. BDS tidak mengirim balasan: keluaran
    perintah muncul di log server (stdout), jadi panel menampilkannya di sana."""
    if os.name != "posix":
        raise ValueError("konsol stdin hanya berlaku di node Linux")
    stdin_open()
    with STDIN_LOCK:
        try:
            fd = os.open(stdin_fifo(), os.O_WRONLY | os.O_NONBLOCK)
        except OSError as exc:
            # Server mati / FIFO belum tersambung: panel harus dapat pesan jelas,
            # bukan traceback 500.
            raise ValueError(f"server tidak menerima perintah (stdin {stdin_fifo()}): {exc}") from exc
        try:
            os.write(fd, (cmd + "\n").encode("utf-8"))
        finally:
            os.close(fd)
    return ""


def rcon_enabled() -> bool:
    """Hanya loader Java punya RCON. BDS: konsol lewat stdin."""
    return loader() not in {"bedrock", "pnx", "powernukkitx"}


def rcon_players() -> tuple[list[str], int | None, str]:
    if not rcon_enabled():
        # BDS: daftar pemain hanya ada di log ("There are X/Y players online:").
        for line in reversed(read_log()):
            m = re.search(r"There are (\d+)/(\d+) players online", line)
            if m:
                return [], int(m.group(2)), ""
        return [], None, ""
    try:
        out = rcon("list")
    except (RconError, OSError, ValueError) as exc:
        return [], None, str(exc)
    online: list[str] = []
    maximum: int | None = None
    match = re.search(r"max of (\d+)", out)
    if match:
        maximum = int(match.group(1))
    if ":" in out:
        names = out.split(":", 1)[1].strip()
        if names and "no players online" not in names.lower():
            online = [n.strip() for n in names.split(",") if n.strip()]
    return online, maximum, ""


def rcon_tps() -> list[float] | None:
    for cmd in ("tps", "spark tps"):
        try:
            out = rcon(cmd)
        except (RconError, OSError, ValueError):
            continue
        nums = re.findall(r"(\d+\.\d+)", out)
        if len(nums) >= 3:
            return [round(float(n), 2) for n in nums[:3]]
    return None


# --------------------------------------------------------------- HTTP & unduh


def http_json(url: str, payload: dict | None = None, timeout: int = 30) -> dict:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 - API publik
        return json.loads(res.read().decode())


def http_text(url: str, timeout: int = 30) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 - API publik
        return res.read().decode("utf-8", "replace")


def download(url: str, dest: Path, timeout: int = 300) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    written = 0
    with urllib.request.urlopen(req, timeout=timeout) as res, open(dest, "wb") as fh:  # noqa: S310
        while True:
            chunk = res.read(262144)
            if not chunk:
                break
            fh.write(chunk)
            written += len(chunk)
    return written


def set_progress(pct: int | None = None, phase: str | None = None, failed: bool = False) -> None:
    with LOCK:
        if pct is not None:
            PROGRESS["pct"] = pct
        if phase is not None:
            PROGRESS["phase"] = phase
        PROGRESS["failed"] = failed
        PROGRESS["ts"] = time.time()


# --------------------------------------------------------------- data server


def sample() -> dict:
    props = read_props()
    pid = svc_pid()
    cpu, mem_used = proc_stats(pid)
    if rcon_enabled():
        players, max_players, rcon_err = rcon_players()
    else:
        players, max_players, rcon_err = [], None, ""
    # Bedrock menyimpan semua dunia di dalam folder `worlds/`.
    world_dirs = ("worlds",) if loader() == "bedrock" else ("world", "world_nether", "world_the_end")
    world_mb = round(sum(dir_mb(mc_dir() / w) for w in world_dirs if (mc_dir() / w).exists()), 2)
    text = unit_text()
    mem_limit = unit_mem_mb(text) or int(conf("MEM_LIMIT_MB", "2048") or 2048)
    # Disk = folder server ini, bukan disk fisik node (48 GB di VPS 1 penyewa
    # menyesatkan). Jatah paket dari conf; tanpa itu (server lama) pakai total fisik.
    used_gb = round(dir_mb(mc_dir()) / 1024, 2) if mc_dir().exists() else 0.0
    storage_gb = float(conf("STORAGE_GB", "") or 0) or None
    jars: list[str] = []
    if mods_dir().is_dir():
        jars = sorted(p.name for p in mods_dir().iterdir() if re.search(r"\.jar(\.disabled)?$", p.name, re.I))
    version_file = mc_dir() / "version.txt"

    return {
        "slug": conf("SLUG", mc_dir().name),
        "name": conf("MC_NAME", socket.gethostname()),
        "service": svc_active(),
        "ready": world_ready(),
        "host": socket.gethostname(),
        "port": int(props.get("server-port", conf("MC_PORT", "25565")) or 25565),
        "public_port": int(conf("PUBLIC_PORT", "") or 0) or None,
        "players": players,
        "max_players": max_players if max_players is not None else int(props.get("max-players", "20") or 20),
        "tps": rcon_tps() if rcon_enabled() else None,
        "cpu": cpu,
        "mem_used": mem_used,
        "mem_limit": mem_limit,
        "mem_pct": round(mem_used / mem_limit * 100, 1) if mem_used and mem_limit else None,
        "mc_version": version_file.read_text().strip() if version_file.exists() else conf("MC_VERSION", ""),
        "loader": loader(),
        "motd": props.get("motd", ""),
        "since": svc_since(),
        "load": " ".join(f"{v:.2f}" for v in os.getloadavg()) if hasattr(os, "getloadavg") else "",
        "uptime": int(float(Path("/proc/uptime").read_text().split()[0])),
        "disk_used": used_gb,
        "disk_total": storage_gb or round(shutil.disk_usage("/").total / 1_073_741_824, 2),
        "net_in": None,
        "net_out": None,
        "world_mb": world_mb,
        "mods": jars,
        "rcon": rcon_enabled() and not rcon_err,
        "rcon_err": rcon_err,
        "console": "stdin" if loader() in {"bedrock", "pnx", "powernukkitx"} else "rcon",
        "online_mode": props.get("online-mode", "true") == "true",
        "log": read_log(),
    }


def metrics() -> dict:
    pid = svc_pid()
    cpu, mem_used = proc_stats(pid)
    text = unit_text()
    mem_limit = unit_mem_mb(text) or int(conf("MEM_LIMIT_MB", "2048") or 2048)
    players = rcon_players()[0] if rcon_enabled() else []
    return {
        "ts": round(time.time(), 3),
        "service": svc_active(),
        "ready": world_ready(),
        "cpu": cpu,
        "mem_used": mem_used,
        "mem_limit": mem_limit,
        "mem_pct": round(mem_used / mem_limit * 100, 1) if mem_used and mem_limit else None,
        "tps": rcon_tps() if rcon_enabled() else None,
        "players": players,
    }


def node_capacity() -> dict:
    cores = os.cpu_count() or 1
    mem_kb = 0
    avail_kb = 0
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemTotal:"):
            mem_kb = int(line.split()[1])
        elif line.startswith("MemAvailable:"):
            avail_kb = int(line.split()[1])
    load1 = os.getloadavg()[0] if hasattr(os, "getloadavg") else None
    disk = shutil.disk_usage("/")

    alloc_cpu = 0
    alloc_mem = 0
    services: list[dict] = []
    for unit in sorted(Path("/etc/systemd/system").glob("mc-*.service")):
        text = unit_text(unit.stem)
        # ponytail: unit yatim (folder server sudah dihapus) jangan dihitung —
        # MemoryMax-nya bikin "sisa RAM" tampak penuh padahal tidak dipakai.
        wd = unit_workdir(unit.stem)
        if wd and not Path(wd).is_dir():
            continue
        cpu_pct = unit_cpu_pct(text)
        mem_mb = unit_mem_mb(text)
        if cpu_pct:
            alloc_cpu += cpu_pct
        if mem_mb:
            alloc_mem += mem_mb
        used_cpu, used_mem = proc_stats(svc_pid(unit.stem))
        services.append({"unit": unit.stem, "cpu_pct": used_cpu, "mem_mb": used_mem})

    total_mem = round(mem_kb / 1024)
    return {
        "cores": cores,
        "mem_mb": total_mem,
        "load1": load1,
        "disk_gb_total": round(disk.total / 1_073_741_824, 1),
        "disk_gb_used": round(disk.used / 1_073_741_824, 1),
        "disk_gb_free": round(disk.free / 1_073_741_824, 1),
        "alloc": {"cpu_pct": alloc_cpu, "mem_mb": alloc_mem},
        # "sisa" = yang benar-benar bisa dipakai sekarang, dibatasi juga oleh
        # jatah yang belum terpakai supaya server lama tetap bisa distart ulang.
        "free": {
            "cpu_pct": round(cores * 100 - alloc_cpu, 1),
            "mem_mb": min(total_mem - alloc_mem, round(avail_kb / 1024)),
        },
        "services": services,
    }


# ---------------------------------------------------------------- berkas


def files_list(rel: str) -> dict:
    root = mc_dir()
    target = safe_join(root, rel)
    if not target.is_dir():
        raise ValueError("bukan folder")
    items = []
    for entry in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        try:
            stat = entry.stat()
        except OSError:
            continue
        items.append({
            "name": entry.name,
            "dir": entry.is_dir(),
            "size": 0 if entry.is_dir() else stat.st_size,
            "mtime": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(stat.st_mtime)),
            "text": entry.is_file() and stat.st_size < 2_000_000,
        })
    return {"dir": "" if target == root else str(target.relative_to(root)), "root": str(root), "items": items}


def files_read(rel: str) -> dict:
    target = safe_join(mc_dir(), rel)
    if not target.is_file():
        raise ValueError("berkas tidak ada")
    if target.stat().st_size > 8_000_000:
        raise ValueError("berkas terlalu besar untuk editor")
    return {"path": rel, "content": target.read_text(encoding="utf-8", errors="replace"), "size": target.stat().st_size}


def files_write(rel: str, content: str) -> dict:
    target = safe_join(mc_dir(), rel)
    write_file_atomic(target, content.encode("utf-8"))
    return {"output": f"tersimpan: {rel}", "result": {"name": target.name, "mb": round(target.stat().st_size / 1_048_576, 3)}}


def files_zip(rel: str) -> dict:
    target = safe_join(mc_dir(), rel)
    if not target.exists():
        raise ValueError("path tidak ada")
    out = target.with_name(target.name + ".zip") if target.is_file() else target.with_suffix(".zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        if target.is_dir():
            for path in target.rglob("*"):
                if path.is_file():
                    zf.write(path, path.relative_to(target.parent))
        else:
            zf.write(target, target.name)
    return {"output": f"zip dibuat: {out.name}", "result": {"name": out.name, "mb": round(out.stat().st_size / 1_048_576, 2)}}


def files_upload(rel_dir: str, name: str, b64: str) -> dict:
    folder = safe_join(mc_dir(), rel_dir)
    folder.mkdir(parents=True, exist_ok=True)
    dest = safe_join(folder, Path(name).name)
    data = base64.b64decode(b64)
    write_file_atomic(dest, data)
    return {"output": f"{dest.name} diunggah ({round(len(data) / 1_048_576, 2)} MB)"}


# ---------------------------------------------------------------- backup


def backups_list() -> dict:
    folder = backup_dir()
    folder.mkdir(parents=True, exist_ok=True)
    items = []
    for entry in folder.iterdir():
        if not entry.is_file():
            continue
        stat = entry.stat()
        items.append({
            "name": entry.name,
            "mb": round(stat.st_size / 1_048_576, 2),
            "mtime": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(stat.st_mtime)),
        })
    items.sort(key=lambda x: x["mtime"], reverse=True)
    return {"items": items}


def backup_worlds(name: str | None = None) -> dict:
    folder = backup_dir()
    folder.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    label = re.sub(r"[^a-z0-9-]+", "-", conf("MC_NAME", mc_dir().name).lower()).strip("-") or "server"
    out = folder / (name or f"{label}-{stamp}.tar.gz")
    world_dirs = ("worlds",) if loader() == "bedrock" else ("world", "world_nether", "world_the_end")
    targets = [p for p in world_dirs if (mc_dir() / p).exists()]
    if not targets:
        targets = [p.name for p in mc_dir().iterdir() if p.is_dir() and p.name not in {"logs", "libraries", "versions"}] if mc_dir().is_dir() else []
    with tarfile.open(out, "w:gz") as tar:
        for rel in targets:
            tar.add(mc_dir() / rel, arcname=rel)
    return {"name": out.name, "mb": round(out.stat().st_size / 1_048_576, 2), "output": f"backup dibuat: {out.name}"}


def restore_backup(name: str) -> dict:
    src = safe_join(backup_dir(), name)
    if not src.is_file():
        raise ValueError("arsip tidak ada")
    run(["systemctl", "stop", service()], timeout=120)
    safety = backup_worlds(f"pre-restore-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz") if (mc_dir() / "world").exists() else {"name": None}
    with tarfile.open(src) as tar:
        for member in tar.getmembers():
            if member.name.startswith("/") or ".." in Path(member.name).parts:
                continue
            tar.extract(member, path=mc_dir(), filter="data") if sys.version_info >= (3, 12) else tar.extract(member, path=mc_dir())
    run(["systemctl", "start", service()], timeout=120)
    return {"output": f"dipulihkan dari {name}", "safety_backup": safety.get("name")}


def backups_zip(name: str) -> dict:
    src = safe_join(backup_dir(), name)
    if not src.is_file():
        raise ValueError("arsip tidak ada")
    out = src.with_suffix(".zip")
    with tarfile.open(src) as tar, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for member in tar.getmembers():
            if not member.isfile():
                continue
            fh = tar.extractfile(member)
            if fh is not None:
                zf.writestr(member.name, fh.read())
    return {"output": f"zip dibuat: {out.name}", "result": {"name": out.name, "mb": round(out.stat().st_size / 1_048_576, 2)}}


# ---------------------------------------------------------------- mods


def mods_index_path() -> Path:
    return mods_dir() / "mods.json"


def mods_index_load() -> dict[str, str]:
    try:
        return json.loads(mods_index_path().read_text())
    except (OSError, ValueError):
        return {}


def mods_index_save(index: dict[str, str]) -> None:
    mods_dir().mkdir(parents=True, exist_ok=True)
    mods_index_path().write_text(json.dumps(index, indent=2, sort_keys=True))


def mods_list() -> dict:
    jars: list[str] = []
    if mods_dir().is_dir():
        jars = sorted(p.name for p in mods_dir().iterdir() if re.search(r"\.jar(\.disabled)?$", p.name, re.I))
    return {"jars": jars, "index": mods_index_load()}


def modrinth_search(query: str, limit: int, offset: int) -> dict:
    if loader() == "bedrock":
        raise ValueError("Bedrock (BDS) tidak punya mod/plugin Modrinth — unggah .mcaddon lewat tab Berkas")
    project_type = "plugin" if loader() in PLUGIN_LOADERS else "mod"
    # server_side:required|optional → hanya mod/plugin yang jalan di server (client-only
    # seperti Iris/Sodium tersaring di sisi Modrinth, bukan sisa di daftar).
    facets = [[f"project_type:{project_type}"], ["server_side:required", "server_side:optional"]]
    if loader() == "fabric":
        facets.append(["categories:fabric"])
    url = "https://api.modrinth.com/v2/search?" + urllib.parse.urlencode({
        "query": query,
        "limit": limit,
        "offset": offset,
        "index": "downloads",
        "facets": json.dumps(facets),
    })
    data = http_json(url)
    # Ikon via proxy panel: CDN Modrinth diblokir sebagian jaringan, jadi browser
    # klien sering gagal memuat gambar langsung (panel di balik NAT/ISP yang sama).
    hits = [{
        "slug": hit.get("slug"),
        "title": hit.get("title"),
        "description": hit.get("description"),
        "downloads": hit.get("downloads"),
        "icon": hit.get("icon_url") or "",
    } for hit in data.get("hits", [])]
    return {"results": hits, "more": offset + limit < (data.get("total_hits") or 0)}


def modrinth_icons(slugs: list[str]) -> dict:
    out: dict[str, dict] = {}
    for chunk_start in range(0, len(slugs), 20):
        chunk = slugs[chunk_start:chunk_start + 20]
        url = "https://api.modrinth.com/v2/projects?" + urllib.parse.urlencode({"ids": json.dumps(chunk)})
        try:
            for project in http_json(url):
                out[project.get("slug", "")] = {"title": project.get("title", ""), "icon": project.get("icon_url") or ""}
        except Exception:  # noqa: BLE001 - ikon opsional, jangan gagalkan daftar
            continue
    return out


def mc_version() -> str:
    version_file = mc_dir() / "version.txt"
    if version_file.exists():
        return version_file.read_text().strip()
    return conf("MC_VERSION", "")


def modrinth_best_file(slug: str, version: str | None = None) -> tuple[str, str]:
    loaders = ["fabric"] if loader() == "fabric" else ["paper", "spigot", "bukkit", "purpur"]
    params: dict[str, str] = {"loaders": json.dumps(loaders)}
    if version:
        params["game_versions"] = json.dumps([version])
    url = f"https://api.modrinth.com/v2/project/{urllib.parse.quote(slug)}/version?" + urllib.parse.urlencode(params)
    versions = http_json(url)
    for item in versions:
        for file in item.get("files", []):
            if file.get("primary"):
                return file["url"], file["filename"]
    raise ValueError(f"{slug}: tidak ada build untuk {loader()} {version or ''}".strip())


def mods_install(slug: str) -> dict:
    if loader() == "bedrock":
        raise ValueError("Bedrock (BDS) tidak punya mod/plugin Modrinth — unggah .mcaddon lewat tab Berkas")
    url, filename = modrinth_best_file(slug, mc_version())
    dest = mods_dir() / filename
    size = download(url, dest, timeout=180)
    index = mods_index_load()
    index[filename] = slug
    mods_index_save(index)
    return {"output": f"dipasang {filename} ({round(size / 1_048_576, 2)} MB)", "result": {"name": filename, "mb": round(size / 1_048_576, 2)}}


def mods_delete(name: str) -> dict:
    target = safe_join(mods_dir(), name)
    if not target.is_file():
        raise ValueError("jar tidak ada")
    target.unlink()
    index = mods_index_load()
    index.pop(name, None)
    mods_index_save(index)
    return {"output": f"dihapus {name}"}


# ---------------------------------------------------------------- schedules

def schedules_file() -> Path:
    return mc_dir() / "schedules.json"


def schedules_list() -> dict:
    try:
        data = json.loads(schedules_file().read_text())
        items = data if isinstance(data, list) else []
    except (OSError, ValueError):
        items = []
    return {"schedules": items}


def schedules_save(body: dict) -> dict:
    """Buat/sunting jadwal: backup | restart | command. Disimpan di schedules.json,
    dijalankan penjadwal internal agent (lihat scheduler_loop)."""
    action_name = str(body.get("action") or "").strip()
    if action_name not in {"backup", "restart", "command"}:
        raise ValueError("aksi harus backup, restart, atau command")
    cron = str(body.get("cron") or "").strip()
    if len(cron.split()) != 5:
        raise ValueError("cron harus 5 bagian (menit jam hari-bulan hari-minggu)")
    name = str(body.get("name") or "").strip() or f"{action_name}-{int(time.time())}"
    item = {"name": name, "action": action_name, "cron": cron}
    if action_name == "command":
        item["arg"] = str(body.get("arg") or "").strip()
        if not item["arg"]:
            raise ValueError("perintah wajib diisi")
    try:
        data = json.loads(schedules_file().read_text())
        items = data if isinstance(data, list) else []
    except (OSError, ValueError):
        items = []
    items = [s for s in items if str(s.get("name")) != name]
    items.append(item)
    schedules_file().write_text(json.dumps(items, indent=2))
    return {"output": f"jadwal {name} disimpan", "result": item}


def _cron_field_match(part: str, value: int, lo: int, hi: int) -> bool:
    for chunk in part.split(","):
        if chunk == "*":
            return True
        if chunk.startswith("*/"):
            try:
                n = int(chunk[2:])
                if n > 0 and (value - lo) % n == 0:
                    return True
            except ValueError:
                pass
            continue
        if "-" in chunk:
            try:
                a, b = chunk.split("-", 1)
                if int(a) <= value <= int(b):
                    return True
            except ValueError:
                pass
            continue
        try:
            if int(chunk) == value:
                return True
        except ValueError:
            pass
    return False


def cron_matches(expr: str, dt: datetime) -> bool:
    """Cron 5 bagian: menit jam hari-bulan hari-minggu (0/7 = Minggu)."""
    parts = expr.split()
    if len(parts) != 5:
        return False
    minute, hour, dom, mon, dow = parts
    return (
        _cron_field_match(minute, dt.minute, 0, 59)
        and _cron_field_match(hour, dt.hour, 0, 23)
        and _cron_field_match(dom, dt.day, 1, 31)
        and _cron_field_match(mon, dt.month, 1, 12)
        and _cron_field_match(dow, (dt.weekday() + 1) % 7, 0, 7)
    )


def run_schedule(item: dict) -> None:
    kind = item.get("action")
    if kind == "backup":
        backup_worlds()
    elif kind == "restart":
        run(["systemctl", "restart", service()], timeout=180)
    elif kind == "command":
        arg = str(item.get("arg") or "")
        if loader() in {"bedrock", "pnx", "powernukkitx"}:
            console_send(arg)
        elif rcon_enabled():
            rcon(arg)


def scheduler_loop() -> None:
    """Penjadwal internal: cek tiap menit, jalankan jadwal yang cocok."""
    last_minute = ""
    while True:
        now = datetime.now()
        stamp = now.strftime("%Y-%m-%d %H:%M")
        if stamp != last_minute:
            last_minute = stamp
            try:
                data = json.loads(schedules_file().read_text())
                items = data if isinstance(data, list) else []
            except (OSError, ValueError):
                items = []
            for item in items:
                if cron_matches(str(item.get("cron") or ""), now):
                    try:
                        run_schedule(item)
                    except Exception as exc:  # noqa: BLE001 - jadwal gagal ≠ agent mati
                        print(f"schedule {item.get('name')} gagal: {exc}", file=sys.stderr, flush=True)
        time.sleep(20)


def schedules_delete(name: str) -> dict:
    try:
        data = json.loads(schedules_file().read_text())
        items = data if isinstance(data, list) else []
    except (OSError, ValueError):
        items = []
    kept = [s for s in items if str(s.get("name")) != name]
    if len(kept) == len(items):
        raise ValueError("jadwal tidak ada")
    schedules_file().write_text(json.dumps(kept, indent=2))
    return {"output": f"jadwal {name} dihapus"}


# ---------------------------------------------------------------- properti & resource


def properties_payload() -> dict:
    if loader() == "bedrock":
        props = read_props()
        items = [{"key": k, "value": props.get(k, "")} for k, _label in BEDROCK_EDITABLE if k in props]
        return {"items": items, "format": "server.properties"}
    items = [{"key": k, "value": v} for k, v in read_props().items()]
    return {"items": items, "format": "server.properties"}


# Kunci yang tak boleh disentuh dari panel: mengubahnya memutus jalur
# panel <-> agent, sehingga server jadi tak bisa dikendalikan lagi.
# Port dialokasikan node saat provisioning; RCON dipakai panel untuk konsol,
# daftar pemain, dan stop rapi.
LOCKED_PROPS = {
    "server-port": "port dialokasikan node",
    "server-portv6": "port dialokasikan node",
    "transport": "nethernet wajib untuk BDS 26.50+ (raknet ditolak server)",
    "enable-lan-visibility": "false wajib, kalau true BDS pindah ke 19132/19133",
    "server-ip": "harus kosong agar dengar semua antarmuka",
    "enable-rcon": "dipakai panel untuk konsol & daftar pemain",
    "rcon.port": "dipakai panel untuk konsol & daftar pemain",
    "rcon.password": "dipakai panel untuk konsol & daftar pemain",
    "query.port": "bisa bentrok dengan server lain di node",
}


def _reject_locked(before: dict[str, str], clean: dict[str, str]) -> None:
    bad = [
        f"{k} ({LOCKED_PROPS[k]})"
        for k, v in clean.items()
        if k in LOCKED_PROPS and str(before.get(k, "")) != str(v)
    ]
    if bad:
        raise ValueError("terkunci, tak bisa diubah dari panel: " + ", ".join(bad))


def properties_save(changes: dict[str, str]) -> dict:
    if not isinstance(changes, dict) or not changes:
        raise ValueError("tidak ada perubahan")
    if loader() == "bedrock":
        allowed = {k for k, _label in BEDROCK_EDITABLE}
        changes = {str(k): str(v) for k, v in changes.items() if str(k) in allowed}
        if not changes:
            raise ValueError("tidak ada kunci server.properties yang dikenal")
    before = read_props()
    clean = {str(k): str(v) for k, v in changes.items() if re.fullmatch(r"[A-Za-z0-9._-]+", str(k))}
    _reject_locked(before, clean)
    write_props(clean)
    changed = {k: v for k, v in clean.items() if before.get(k) != v}
    restart_keys = {"online-mode", "level-name", "level-seed", "view-distance", "simulation-distance"}
    return {"result": {"changed": changed, "restart_needed": bool(set(changed) & restart_keys)}}


def resources_payload() -> dict:
    text = unit_text()
    exec_line = unit_exec(text)
    xms, xmx = jvm_heap_mb(exec_line)
    return {
        "service": svc_active(),
        "xms_mb": xms,
        "heap_mb": xmx,
        "mem_total_mb": None,
        "mem_max_mb": unit_mem_mb(text),
        "cpu_pct": unit_cpu_pct(text) or 0,
        "cores": os.cpu_count() or 1,
        "exec": exec_line,
    }


def resources_save(body: dict) -> dict:
    xms = int(body.get("xms_mb") or 0)
    xmx = int(body.get("xmx_mb") or 0)
    cpu = int(body.get("cpu_pct") or 0)
    restart = bool(body.get("restart"))
    if xmx < 512:
        raise ValueError("Xmx minimal 512 MB")
    if xms < 128:
        raise ValueError("Xms minimal 128 MB")
    if xms > xmx:
        raise ValueError("Xms tidak boleh lebih besar dari Xmx")

    text = unit_text()
    if not text:
        raise ValueError(f"unit {service()}.service tidak ada")
    exec_line = unit_exec(text)
    if "-jar" not in exec_line:
        # BDS native: tanpa JVM, heap tidak ada. Hanya kuota RAM yang berlaku.
        new_exec = exec_line
        quota = xmx
    else:
        new_exec = re.sub(r"-Xms\d+[MmGg]", f"-Xms{xms}M", exec_line)
        new_exec = re.sub(r"-Xmx\d+[MmGg]", f"-Xmx{xmx}M", new_exec)
        if "-Xms" not in new_exec:
            new_exec = new_exec.replace("-jar", f"-Xms{xms}M -Xmx{xmx}M -jar", 1)
        quota = xmx + 768
    lines = [line for line in text.splitlines() if not line.startswith("ExecStart=")]
    out: list[str] = []
    for line in lines:
        if line.startswith(("MemoryMax=", "MemoryHigh=", "MemorySwapMax=", "CPUQuota=")):
            continue
        out.append(line)
        if line.startswith("Type="):
            continue
    out.insert(out.index("[Service]") + 1, f"ExecStart={new_exec}")
    # Batas memori ditulis ulang lengkap: tanpa MemoryHigh/MemorySwapMax, tab
    # Resources akan menghapus isolasi ala Pterodactyl yang dipasang saat provisioning.
    out.append(f"MemoryHigh={int(quota * 0.95)}M")
    out.append(f"MemoryMax={quota}M")
    out.append("MemorySwapMax=0")
    if cpu:
        out.append(f"CPUQuota={cpu}%")
    unit_write(service(), "\n".join(out) + "\n")
    if restart:
        run(["systemctl", "restart", service()], timeout=180)
    return {"result": {"output": f"{'heap' if quota != xmx else 'RAM'} {xms}/{xmx} MB, kuota {quota} MB, CPU {cpu or 'tanpa batas'}%" + (" · restart" if restart else "")}}


# ---------------------------------------------------------------- versi


def versions_for(software: str) -> list[str]:
    """Versi rilis per software, terbaru lebih dulu."""
    sw = (software or "vanilla").lower()
    if sw == "bedrock":
        # MCJars mengindeks semua build BDS resmi; hanya stable (tanpa -preview).
        try:
            page = http_text("https://mcjars.com/bedrock.md?full=1")
        except Exception:  # noqa: BLE001 - offline: pakai yang diketahui
            return [BEDROCK_FALLBACK_VERSION]
        found = re.findall(r"bedrock-server-(\d+\.\d+\.\d+\.\d+)\.zip", page)
        versions = [v for v in dict.fromkeys(found) if "preview" not in v]
        return versions or [BEDROCK_FALLBACK_VERSION]
    if sw == "paper":
        data = http_json("https://fill.papermc.io/v3/projects/paper/versions")
        ids = [
            v if isinstance(v, str) else ((v.get("version") or {}).get("id") or "")
            for v in data.get("versions", [])
        ]
        return [v for v in dict.fromkeys(ids) if v and re.fullmatch(r"\d+(\.\d+)*", v)]
    if sw == "purpur":
        return list(reversed(http_json("https://api.purpurmc.org/v2/purpur").get("versions", [])))
    return manifest_versions()


def versions_payload() -> dict:
    current = mc_version()
    try:
        versions = versions_for(loader())
    except Exception:  # noqa: BLE001 - offline: tampilkan yang diketahui saja
        versions = [current] if current else []
    return {"current": current, "versions": versions}


def manifest_versions() -> list[str]:
    data = http_json("https://launchermeta.mojang.com/mc/game/version_manifest_v2.json")
    return [v["id"] for v in data.get("versions", []) if v.get("type") == "release"]


def server_jar_url(software: str, version: str) -> tuple[str, str]:
    if software == "bedrock":
        return BEDROCK_URL.format(v=version or BEDROCK_FALLBACK_VERSION), "bedrock-server.zip"
    if software == "fabric":
        data = http_json("https://meta.fabricmc.net/v2/versions/loader/" + urllib.parse.quote(version))
        loader_version = data[0]["loader"]["version"]
        return f"https://meta.fabricmc.net/v2/versions/loader/{version}/{loader_version}/server/jar", "server.jar"
    if software == "paper":
        latest = http_json(f"https://fill.papermc.io/v3/projects/paper/versions/{urllib.parse.quote(version)}/builds/latest")
        dl = latest["downloads"]["server:default"]
        return dl["url"], dl["name"]
    if software == "purpur":
        return f"https://api.purpurmc.org/v2/purpur/{version}/latest/download", "server.jar"
    manifest = http_json("https://launchermeta.mojang.com/mc/game/version_manifest_v2.json")
    for entry in manifest["versions"]:
        if entry["id"] == version:
            detail = http_json(entry["url"])
            return detail["downloads"]["server"]["url"], "server.jar"
    raise ValueError(f"versi vanilla {version} tidak ditemukan")


def version_change(body: dict) -> dict:
    target = str(body.get("mc") or "").strip()
    if not target:
        raise ValueError("versi tujuan kosong")
    current = mc_version()
    if target == current:
        raise ValueError("server sudah di versi itu")
    backup = backup_worlds()
    jar_name = ensure_server(mc_dir(), "fabric" if loader() == "fabric" else loader(), target)
    (mc_dir() / "version.txt").write_text(target)
    text = unit_text()
    if text:
        exec_line = unit_exec(text)
        new_exec = re.sub(r"-jar\s+\S+", f"-jar {jar_name}", exec_line)
        if new_exec != exec_line:
            unit_write(service(), text.replace(exec_line, new_exec))
    moved: list[str] = []
    disabled = mc_dir() / f"mods-disabled-{current or 'lama'}"
    for jar in list(mods_dir().glob("*.jar")):
        try:
            _u, _f = modrinth_best_file(mods_index_load().get(jar.name, jar.stem), target)
        except Exception:  # noqa: BLE001 - tanpa build untuk versi baru → nonaktifkan
            disabled.mkdir(exist_ok=True)
            shutil.move(str(jar), str(disabled / jar.name))
            moved.append(jar.name)
    run(["systemctl", "restart", service()], timeout=180)
    return {"result": {"mc": target, "backup": backup.get("name"), "mods_disabled": moved, "output": f"versi {target} dipasang"}}


# ---------------------------------------------------------------- aksi


def action(body: dict) -> dict:
    kind = str(body.get("action") or "").strip()
    if kind in {"start", "stop", "restart"}:
        code, out = run(["systemctl", kind, service()], timeout=180)
        if code != 0:
            raise ValueError(out.strip()[-300:] or f"systemctl {kind} gagal")
        return {"output": out.strip() or f"{kind} dikirim"}
    if kind in {"cmd", "player"} and not rcon_enabled() and loader() not in {"bedrock", "pnx", "powernukkitx"}:
        raise ValueError("server ini tidak punya RCON — perintah konsol tidak bisa dikirim dari panel")
    if kind == "cmd":
        cmd = str(body.get("cmd") or "").strip()
        if not cmd:
            raise ValueError("perintah kosong")
        if loader() in {"bedrock", "pnx", "powernukkitx"}:
            return {"output": console_send(cmd)}
        return {"output": rcon(cmd)}
    if kind == "player":
        name = str(body.get("name") or "").strip()
        sub = str(body.get("sub") or "").strip()
        arg = str(body.get("arg") or "").strip()
        if not name or not sub:
            raise ValueError("nama pemain dan sub-perintah wajib")
        line = f"{sub} {name} {arg}".strip()
        if loader() in {"bedrock", "pnx", "powernukkitx"}:
            return {"output": console_send(line)}
        return {"output": rcon(line)}
    raise ValueError(f"aksi tidak dikenal: {kind}")


# ---------------------------------------------------------------- provision


def unit_mc_text(name: str, directory: Path, heap_mb: int, ram_mb: int, cpu_pct: int, jar: str = "server.jar") -> str:
    # Isolasi ala Pterodactyl: kuota hanya membatasi server sendiri, jadi yang
    # kelebihan muatan dibunuh+restart sendiri tanpa mengganggu server lain.
    #   MemoryHigh 95% -> JVM throttled (GC makin rajin) sebelum hard limit;
    #   MemorySwapMax 0 -> tak boleh pinjam swap node (RAM node cuma ~2 GB);
    #   MemoryMax       -> hard kill (OOM) di 100% kuota, unit restart sendiri.
    # BDS native: tidak ada JVM, jadi -Xms/-Xmx tidak berlaku (heap diatur
    # `memory-limit` di server.properties kalau perlu).
    native = not jar.endswith(".jar")
    jvm = "" if native else f" -Xms{heap_mb}M -Xmx{heap_mb}M"
    limits = f"MemoryHigh={int(ram_mb * 0.95)}M\n" if ram_mb else ""
    limits += f"MemoryMax={ram_mb}M\n" if ram_mb else ""
    limits += "MemorySwapMax=0\n" if ram_mb else ""
    limits += f"CPUQuota={cpu_pct}%\n" if cpu_pct else ""
    # BDS: konsol panel = stdin proses (tak ada RCON). FIFO dibuat agent, unit
    # menyambungkannya sebagai stdin; tanpa baris ini stdin = /dev/null dan
    # perintah panel tak pernah sampai ke server.
    stdin = ""
    if native:
        fifo = Path(conf("MC_STDIN", "/run/mc-agent/console.sock"))
        stdin = f"StandardInput={fifo}\nStandardInputMode=fd\n"
    return (
        "[Unit]\n"
        f"Description=Minecraft {name}\n"
        "After=network-online.target\n"
        "Wants=network-online.target\n\n"
        "[Service]\n"
        "Type=simple\n"
        f"WorkingDirectory={directory}\n"
        f"ExecStart={directory / jar}{jvm} nogui\n"
        f"{limits}"
        f"{stdin}"
        "Restart=always\n"
        "RestartSec=10\n"
        # 143 = SIGTERM (systemctl stop). Tanpa ini unit ditandai "failed"
        # tiap stop normal, padahal server berhenti rapi.
        "SuccessExitStatus=0 1 143\n\n"
        "[Install]\n"
        "WantedBy=multi-user.target\n"
    )


def ensure_server(directory: Path, software: str, version: str) -> str:
    """Unduh/instal server. Mengembalikan nama binari/jar yang harus dijalankan.

    Bedrock: BDS resmi Mojang = ZIP native (tanpa Java). Isi ZIP punya satu
    folder; binari `bedrock_server` harus executable.
    Fabric: `meta.fabricmc.net/.../server/jar` hanya ada untuk versi yang sudah
    dipublikasikan; untuk versi baru endpoint itu 404. Karena itu selalu lewat
    fabric-installer resmi, yang juga mengunduh server Minecraft-nya.
    """
    directory.mkdir(parents=True, exist_ok=True)
    if software == "bedrock":
        url, name = server_jar_url(software, version)
        zip_path = directory / name
        download(url, zip_path, timeout=900)
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(directory)
        zip_path.unlink(missing_ok=True)
        binary = directory / "bedrock_server"
        if not binary.exists():
            found = list(directory.rglob("bedrock_server"))
            if not found:
                raise ValueError("bedrock_server tidak ada di dalam ZIP BDS")
            binary = found[0]
        binary.chmod(0o755)
        return str(binary.relative_to(directory))
    if software == "fabric":
        installer = http_json("https://meta.fabricmc.net/v2/versions/installer")[0]["url"]
        jar = directory / "fabric-installer.jar"
        download(installer, jar, timeout=300)
        loaders = http_json("https://meta.fabricmc.net/v2/versions/loader/" + urllib.parse.quote(version))
        loader_version = loaders[0]["loader"]["version"]
        code, out = run(
            [
                java_bin(), "-jar", str(jar), "server",
                "-dir", str(directory),
                "-mcversion", version,
                "-loader", loader_version,
                "-downloadMinecraft",
            ],
            timeout=900,
        )
        if code != 0:
            raise ValueError(f"fabric installer gagal: {out.strip()[-300:]}")
        return "fabric-server-launch.jar"
    url, _name = server_jar_url(software, version)
    download(url, directory / "server.jar", timeout=900)
    return "server.jar"



def unit_agent_text(name: str, conf_path: Path) -> str:
    return (
        "[Unit]\n"
        f"Description=MC agent for {name}\n"
        "After=network-online.target\n\n"
        "[Service]\n"
        "Type=simple\n"
        f"ExecStart=/usr/bin/python3 {Path(__file__).resolve()} --conf {conf_path}\n"
        "Restart=always\n"
        "RestartSec=5\n\n"
        "[Install]\n"
        "WantedBy=multi-user.target\n"
    )


def used_agent_ports() -> set[int]:
    ports: set[int] = set()
    for path in Path("/etc").glob("mc-agent*.conf"):
        for line in path.read_text(errors="replace").splitlines():
            if line.startswith("PORT="):
                try:
                    ports.add(int(line.split("=", 1)[1].strip()))
                except ValueError:
                    pass
    ports.add(agent_port())
    return ports


def port_busy(port: int, software: str) -> bool:
    """Port dipakai server lain di node ini? Bedrock UDP, Java TCP — boleh nomor sama."""
    udp = software == "bedrock"
    for conf_file in Path("/etc").glob("mc-agent*.conf"):
        try:
            text = conf_file.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if f"MC_PORT={port}" not in text:
            continue
        other_udp = "LOADER=bedrock" in text
        if other_udp == udp:
            return True
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM if udp else socket.SOCK_STREAM) as probe:
        try:
            probe.bind(("0.0.0.0", port))
        except OSError:
            return True
    return False


def free_agent_port(start: int = 8091) -> int:
    used = used_agent_ports()
    port = start
    while port in used:
        port += 1
    return port


def rand_hex(bytes_: int) -> str:
    return os.urandom(bytes_).hex()


def provision(payload: dict) -> dict:
    name = str(payload.get("name") or "Server").strip()
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or f"server-{int(time.time())}"
    software = str(payload.get("software") or "fabric").lower()
    version = str(payload.get("mc_version") or "")
    heap_mb = int(payload.get("heap_mb") or 1024)
    ram_mb = int(payload.get("ram_mb") or heap_mb + 768)
    cpu_pct = int(payload.get("cpu_pct") or 0)
    mc_port = int(payload.get("port") or (BEDROCK_DEFAULT_PORT if software == "bedrock" else 25565))
    public_port = int(payload.get("public_port") or 0) or None
    skipped: list[str] = []
    # Port listen sudah dialokasikan node (unik per server) — jangan digeser lagi.
    if port_busy(mc_port, software):
        skipped.append(f"port {mc_port} dipakai")
    if software == "bedrock" and not version:
        raise ValueError("versi bedrock wajib (contoh: 1.26.66.1)")

    set_progress(3, f"menyiapkan folder {slug}")
    directory = Path("/opt/mc-servers") / slug
    directory.mkdir(parents=True, exist_ok=True)

    set_progress(8, f"mengunduh {software} {version}")
    jar_name = ensure_server(directory, software, version)
    (directory / "version.txt").write_text(version)

    set_progress(45, "menulis konfigurasi")
    rcon_pass = rand_hex(12)
    if software == "bedrock":
        # BDS wajib EULA Mojang; tanpa ini server menolak start.
        write_bds_config(directory, name, mc_port, payload, rcon_pass)
        (directory / "eula.txt").write_text("eula=true\n")
    else:
        write_props_to(directory / "server.properties", build_props(name, mc_port, rcon_pass, payload))
        (directory / "eula.txt").write_text("eula=true\n")


    set_progress(55, "memasang mod performa")
    if payload.get("perf_template") and software == "fabric":
        for slug_mod in PERF_MODS:
            try:
                file_url, filename = modrinth_best_file_for(slug_mod, "fabric", version)
                download(file_url, directory / "mods" / filename, timeout=180)
            except Exception as exc:  # noqa: BLE001 - mod opsional
                skipped.append(f"{slug_mod}: {exc}")
    elif payload.get("perf_template") and software in {"paper", "purpur"}:
        for slug_mod in PERF_PLUGINS:
            try:
                file_url, filename = modrinth_best_file_for(slug_mod, "paper", version)
                download(file_url, directory / "plugins" / filename, timeout=180)
            except Exception as exc:  # noqa: BLE001
                skipped.append(f"{slug_mod}: {exc}")

    set_progress(75, "menulis unit systemd")
    agent_port_new = free_agent_port()
    token = rand_hex(16)
    svc = f"mc-{slug}"
    unit_write(svc, unit_mc_text(name, directory, heap_mb, ram_mb, cpu_pct, jar_name))

    conf_path = Path(f"/etc/mc-agent-{slug}.conf")
    conf_path.write_text(
        "\n".join([
            f"MC_DIR={directory}",
            f"MC_NAME={name}",
            f"MC_PORT={mc_port}",
            f"PUBLIC_PORT={public_port or ''}",
            f"MC_VERSION={version}",
            f"SLUG={slug}",
            f"SERVICE={svc}",
            f"PORT={agent_port_new}",
            "HOST=127.0.0.1",
            f"TOKEN={token}",
            "RCON_HOST=127.0.0.1",
            "RCON_PORT=25575",
            f"RCON_PASS={rcon_pass}",
            f"MEM_LIMIT_MB={ram_mb}",
            f"STORAGE_GB={payload.get('storage_gb') or 5}",
            f"BACKUP_DIR=/var/backups/minecraft/{slug}",
            f"LOADER={software}",
            # BDS: konsol panel lewat stdin (FIFO), bukan RCON.
            f"MC_STDIN=/run/mc-agent/{slug}.sock",
            "",
        ]),
        encoding="utf-8",
    )
    conf_path.chmod(0o600)
    agent_unit = f"mc-agent-{slug}"
    unit_write(agent_unit, unit_agent_text(name, conf_path))

    set_progress(88, "menyalakan server")
    run(["systemctl", "enable", "--now", svc], timeout=120)
    run(["systemctl", "enable", "--now", agent_unit], timeout=120)

    set_progress(100, "selesai")
    return {
        "host": socket.gethostname(),
        "name": name,
        "agent_port": agent_port_new,
        "token": token,
        "software": software,
        "mc_version": version,
        "port": mc_port,
        "slug": slug,
        "skipped": skipped,
        "output": f"{name} hidup di port {mc_port}, agent :{agent_port_new}",
    }


def get_free_rcon_port(start: int = 25575) -> int:
    """Port RCON unik per server Java: satu node bisa punya banyak server.

    Port yang sudah tertulis di conf lain dilewati, lalu dicek apakah benar-benar
    bisa bind (server lama mungkin memakai port tanpa jejak conf yang terbaca).
    """
    taken: set[int] = set()
    for path in Path("/etc").glob("mc-agent*.conf"):
        for line in path.read_text(errors="replace").splitlines():
            if line.startswith("RCON_PORT="):
                try:
                    taken.add(int(line.split("=", 1)[1].strip()))
                except ValueError:
                    pass
    port = start
    while port in taken or port > 65535:
        port += 1
        if port > 65535:
            raise ValueError("port RCON habis")
    while True:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.bind(("127.0.0.1", port))
                return port
            except OSError:
                port += 1


def build_props(name: str, mc_port: int, rcon_pass: str, payload: dict) -> dict[str, str]:
    props = {
        "motd": str(payload.get("motd") or name),
        "server-port": str(mc_port),
        "max-players": str(payload.get("max_players") or 20),
        "gamemode": str(payload.get("gamemode") or "survival"),
        "difficulty": str(payload.get("difficulty") or "easy"),
        "view-distance": str(payload.get("view_distance") or 10),
        "simulation-distance": str(payload.get("sim_distance") or 10),
        "online-mode": "true" if payload.get("online_mode", True) else "false",
        "white-list": "true" if payload.get("whitelist") else "false",
        "enable-rcon": "true",
        "rcon.port": str(get_free_rcon_port()),
        "rcon.password": rcon_pass,
        "enable-command-block": "true",
        "level-name": "world",
        "spawn-protection": "0",
    }
    if payload.get("seed"):
        props["level-seed"] = str(payload["seed"])
    return props


def write_bds_config(directory: Path, name: str, mc_port: int, payload: dict, rcon_pass: str) -> None:
    """server.properties BDS.

    `transport=nethernet` wajib untuk BDS 26.50+ (raknet ditolak: "NetherNet is
    the only supported transport type"). NetherNet membuka listener TCP di
    `server-port` (handshake signaling) lalu UDP per-klien; port alokasi node
    tetap dipakai, jadi tidak perlu pindah ke 19132.
    `enable-lan-visibility=false` mencegah server pindah ke port default.
    BDS tidak punya RCON — konsol panel lewat stdin (lihat unit_mc_text).
    """
    udp_ports = ""
    if payload.get("udp_public_port"):
        udp_ports = (
            f"{payload['public_ip']}:{payload['udp_public_port']}:{mc_port}"
            if payload.get("public_ip")
            else f"{payload['udp_public_port']}:{mc_port}"
        )
    props = {
            "server-port": str(mc_port),
            # BDS menolak start kalau server-port == server-portv6 (dua bind di
            # port sama). IPv6 tidak dipakai node, jadi biarkan default 19133.
            "server-portv6": "19133",
            "transport": "nethernet",
            "enable-lan-visibility": "false",
            "motd": str(payload.get("motd") or name),
            "max-players": str(payload.get("max_players") or 20),
            "gamemode": str(payload.get("gamemode") or "survival"),
            "difficulty": str(payload.get("difficulty") or "easy"),
            "view-distance": str(payload.get("view_distance") or 10),
            "tick-distance": "4",
            "online-mode": "true" if payload.get("online_mode", True) else "false",
            "allow-list": "true" if payload.get("whitelist") else "false",
            "level-name": "world",
            "level-seed": str(payload.get("seed") or ""),
            "enable-rcon": "true",
            "rcon.port": str(get_free_rcon_port()),
            "rcon.password": rcon_pass,
            "server-authoritative-movement": "server-auth",
    }
    if udp_ports:
        props["server-udp-ports"] = udp_ports
    write_props_to(directory / "server.properties", props)


def write_props_to(path: Path, props: dict[str, str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(f"{k}={v}" for k, v in props.items()) + "\n", encoding="utf-8")


def modrinth_best_file_for(slug: str, software: str, version: str) -> tuple[str, str]:
    loaders = ["fabric"] if software == "fabric" else ["paper", "spigot", "bukkit", "purpur"]
    url = f"https://api.modrinth.com/v2/project/{urllib.parse.quote(slug)}/version?" + urllib.parse.urlencode({
        "loaders": json.dumps(loaders),
        "game_versions": json.dumps([version]),
    })
    for item in http_json(url):
        for file in item.get("files", []):
            if file.get("primary"):
                return file["url"], file["filename"]
    raise ValueError("tidak ada build")


def purge() -> dict:
    name = service()
    slug = conf("SLUG", "")
    agent_unit = f"mc-agent-{slug}" if slug else ""
    run(["systemctl", "disable", "--now", name], timeout=120)
    # Urutan penting: berkas dulu, unit agent dirinya sendiri terakhir — kalau unit
    # agent dimatikan lebih dulu, proses yang sedang menangani request ini ikut mati
    # dan sisa berkas tidak pernah terhapus.
    for path in (unit_path(name), unit_path(agent_unit) if agent_unit else None):
        if path is None:
            continue
        try:
            path.unlink()
        except OSError:
            pass
    conf_file = Path(f"/etc/mc-agent-{slug}.conf") if slug else Path(conf("CONF_PATH", "/etc/mc-agent.conf"))
    try:
        conf_file.unlink()
    except OSError:
        pass
    shutil.rmtree(mc_dir(), ignore_errors=True)
    run(["systemctl", "daemon-reload"], timeout=60)
    if agent_unit:
        run(["systemctl", "disable", "--now", agent_unit], timeout=60)
    return {"output": f"{name} dan folder {mc_dir()} dihapus"}


# ---------------------------------------------------------------- HTTP


class Handler(BaseHTTPRequestHandler):
    server_version = "mc-agent/2.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:  # noqa: D102 - senyap
        return

    # -- util balasan
    def _send(self, code: int, payload: object) -> None:
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path: Path, download: bool) -> None:
        if not path.is_file():
            self._send(404, {"error": "berkas tidak ada"})
            return
        size = path.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        if download:
            self.send_header("Content-Disposition", f'attachment; filename="{path.name}"')
        self.end_headers()
        with open(path, "rb") as fh:
            shutil.copyfileobj(fh, self.wfile, 262144)

    def _auth_ok(self) -> bool:
        token = conf("TOKEN", "")
        if not token:
            self._send(500, {"error": "TOKEN kosong di conf agent"})
            return False
        if self.headers.get("X-Agent-Token", "") != token:
            self._send(401, {"error": "token agent tidak cocok"})
            return False
        return True

    def _body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode())
        except ValueError as exc:
            raise ValueError(f"body bukan JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ValueError("body harus objek JSON")
        return data

    def relay(self, full: str) -> None:
        """Teruskan permintaan mentah ke agent per-server di 127.0.0.1:<port>.

        Node hanya punya satu port yang diteruskan NAT (8090). Agent per-server
        (8091+) hidup di host yang sama tapi tak terjangkau dari luar, jadi panel
        memanggilnya lewat sini. Tanpa ini panel menyimpan url :8091 dan
        menghasilkan "Unexpected token '<'" (halaman HTML penyewa lain) atau
        "tak terjangkau" (NAT hairpin mati).

        Query string ikut (dipakai /files?download=, /versions?software=) dan
        badan balasan disalin apa adanya — unduhan arsip bisa ratusan MB, jadi
        jangan ditampung di memori atau dipaksa JSON.
        """
        m = re.fullmatch(r"/s/(\d+)(/.*)", full)
        if not m:
            self._send(404, {"error": "endpoint tidak dikenal"})
            return
        port, rest = int(m.group(1)), m.group(2)
        # Port 8090 = node ini sendiri; relai ke dirinya sendiri = loop tak berujung.
        if port == agent_port() or port < 1024 or port > 65535:
            self._send(400, {"error": "port relai tidak sah"})
            return
        token = ""
        for c in Path("/etc").glob("mc-agent*.conf"):
            lines = c.read_text(errors="replace").splitlines()
            if any(l.startswith("PORT=") and l.split("=", 1)[1].strip() == str(port) for l in lines):
                for l in lines:
                    if l.startswith("TOKEN="):
                        token = l.split("=", 1)[1].strip()
        if not token:
            self._send(404, {"error": f"tidak ada agent untuk port {port}"})
            return
        # Panel hanya tahu token server, bukan token node. Terima keduanya:
        # relai tetap tertutup untuk pihak lain karena keduanya rahasia.
        got = self.headers.get("X-Agent-Token", "")
        if got not in (token, conf("TOKEN", "")):
            self._send(401, {"error": "token agent tidak cocok"})
            return
        body = None
        if self.command == "POST":
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = {"X-Agent-Token": token}
        if body is not None:
            headers["Content-Type"] = "application/json"
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=1800)
        try:
            conn.request(self.command, rest, body=body, headers=headers)
            res = conn.getresponse()
            self.send_response(res.status)
            for key in ("Content-Type", "Content-Length", "Content-Disposition"):
                val = res.getheader(key)
                if val:
                    self.send_header(key, val)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            while True:
                chunk = res.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:  # noqa: BLE001
            try:
                self._send(502, {"error": f"relai gagal: {exc}"})
            except (BrokenPipeError, ConnectionResetError):
                pass
        finally:
            conn.close()

    # -- GET
    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = urllib.parse.parse_qs(parsed.query)
        if path == "/health":
            self._send(200, {"ok": True, "name": conf("MC_NAME", ""), "service": svc_active()})
            return
        if path.startswith("/s/"):
            self.relay(self.path)
            return
        if not self._auth_ok():
            return
        try:
            if path == "/status":
                self._send(200, sample())
            elif path == "/metrics":
                self._send(200, metrics())
            elif path == "/node":
                self._send(200, node_capacity())
            elif path == "/files":
                if "download" in query:
                    self._file(safe_join(mc_dir(), query["download"][0]), True)
                elif "read" in query:
                    self._send(200, files_read(query["read"][0]))
                else:
                    self._send(200, files_list(query.get("dir", [""])[0]))
            elif path == "/backups":
                self._send(200, backups_list())
            elif path == "/backups/download":
                self._file(safe_join(backup_dir(), query.get("name", [""])[0]), True)
            elif path == "/mods":
                self._send(200, mods_list())
            elif path == "/properties":
                self._send(200, properties_payload())
            elif path == "/resources":
                self._send(200, resources_payload())
            elif path == "/schedules":
                self._send(200, schedules_list())
            elif path == "/versions":
                self._send(200, versions_payload())
            elif path == "/provision/status":
                with LOCK:
                    self._send(200, {"progress": dict(PROGRESS)})
            elif path == "/provision/versions":
                software = (query.get("software", ["vanilla"])[0] or "vanilla").lower()
                self._send(200, {"versions": versions_for(software)})
            elif path == "/provision/perfset":
                software = (query.get("software", ["fabric"])[0] or "fabric").lower()
                version = query.get("mc", [""])[0]
                slugs = PERF_MODS if software == "fabric" else PERF_PLUGINS
                items = []
                for slug in slugs:
                    item = {"slug": slug, "available": False}
                    try:
                        _url, filename = modrinth_best_file_for(slug, software, version)
                        item.update({"file": filename, "available": True})
                    except Exception as exc:  # noqa: BLE001
                        item["reason"] = str(exc)[:120]
                    items.append(item)
                self._send(200, {"items": items})
            else:
                self._send(404, {"error": f"endpoint tidak dikenal: {path}"})
        except ValueError as exc:
            self._send(400, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._send(500, {"error": f"{type(exc).__name__}: {exc}"})

    # -- POST
    def do_POST(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path.startswith("/s/"):
            self.relay(self.path)
            return
        if not self._auth_ok():
            return
        try:
            body = self._body()
            if path == "/action":
                self._send(200, action(body))
            elif path == "/files":
                op = str(body.get("op") or "")
                if op == "write":
                    self._send(200, files_write(str(body.get("path") or ""), str(body.get("content") or "")))
                elif op == "zip":
                    self._send(200, files_zip(str(body.get("path") or "")))
                elif op == "upload":
                    self._send(200, files_upload(str(body.get("dir") or ""), str(body.get("name") or ""), str(body.get("b64") or "")))
                else:
                    self._send(400, {"error": f"op berkas tidak dikenal: {op}"})
            elif path == "/backups":
                op = str(body.get("op") or "")
                if op == "create":
                    self._send(200, backup_worlds())
                elif op == "delete":
                    name = str(body.get("name") or "")
                    target = safe_join(backup_dir(), name)
                    if not target.is_file():
                        raise ValueError("arsip tidak ada")
                    target.unlink()
                    self._send(200, {"output": f"dihapus {name}"})
                elif op == "zip":
                    self._send(200, backups_zip(str(body.get("name") or "")))
                else:
                    self._send(400, {"error": f"op backup tidak dikenal: {op}"})
            elif path == "/restore":
                self._send(200, {"result": restore_backup(str(body.get("name") or ""))})
            elif path == "/mods":
                op = str(body.get("op") or "")
                if op == "search":
                    self._send(200, modrinth_search(str(body.get("q") or ""), 12, 0))
                elif op == "popular":
                    limit = min(int(body.get("limit") or 8), 40)
                    offset = max(int(body.get("offset") or 0), 0)
                    self._send(200, modrinth_search("", limit, offset))
                elif op == "icons":
                    slugs = [str(s) for s in (body.get("slugs") or [])][:40]
                    self._send(200, modrinth_icons(slugs))
                elif op == "install":
                    self._send(200, mods_install(str(body.get("slug") or "")))
                elif op == "delete":
                    self._send(200, mods_delete(str(body.get("name") or "")))
                elif op == "schedule_delete":
                    self._send(200, schedules_delete(str(body.get("name") or "")))
                else:
                    self._send(400, {"error": f"op mods tidak dikenal: {op}"})
            elif path == "/properties":
                changes = body.get("changes") or {}
                if not isinstance(changes, dict):
                    raise ValueError("changes harus objek")
                self._send(200, properties_save(changes))
            elif path == "/resources":
                self._send(200, resources_save(body))
            elif path == "/schedules":
                op = str(body.get("op") or "")
                if op == "delete":
                    self._send(200, schedules_delete(str(body.get("name") or "")))
                elif op == "save":
                    self._send(200, schedules_save(body))
                else:
                    self._send(400, {"error": f"op schedules tidak dikenal: {op}"})
            elif path == "/version":
                self._send(200, version_change(body))
            elif path == "/purge":
                # Jawab dulu, bersihkan di latar belakang: proses ini akan mematikan
                # unit agent-nya sendiri, jadi respons tidak mungkin dikirim sesudahnya.
                threading.Thread(target=purge, daemon=True).start()
                self._send(200, {"output": "pembersihan dijalankan"})
            elif path == "/provision":
                self._send(200, {"result": provision(body)})
            else:
                self._send(404, {"error": f"endpoint tidak dikenal: {path}"})
        except ValueError as exc:
            self._send(400, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._send(500, {"error": f"{type(exc).__name__}: {exc}"})


def main() -> int:
    global CONF
    conf_path = DEFAULT_CONF
    if "--conf" in sys.argv:
        conf_path = sys.argv[sys.argv.index("--conf") + 1]
    CONF = load_conf(conf_path)
    CONF["CONF_PATH"] = conf_path
    port = agent_port()
    if "--port" in sys.argv:
        port = int(sys.argv[sys.argv.index("--port") + 1])
    # ponytail: agent per-server dengar di loopback (HOST=127.0.0.1 di conf-nya)
    # supaya tak ada jalan masuk kedua dari internet; panel memanggilnya lewat
    # relai node :8090. Node sendiri tetap 0.0.0.0 karena satu-satunya pintu.
    httpd = ThreadingHTTPServer((conf("HOST", "0.0.0.0"), port), Handler)
    # Penjadwal internal (backup/restart/perintah otomatis) hidup selama agent jalan.
    threading.Thread(target=scheduler_loop, daemon=True).start()
    print(f"mc-agent {conf('MC_NAME', socket.gethostname())} listening on :{port} (dir {mc_dir()})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
