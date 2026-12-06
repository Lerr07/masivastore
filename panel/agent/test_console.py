"""Cek konsol BDS lewat stdin (pengganti RCON yang tak ada di BDS 1.26+).

`python3 agent/test_console.py`
"""

import os
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import agent  # noqa: E402

tmp = Path(tempfile.mkdtemp(prefix="console-test-"))
agent.CONF.update({
    "MC_DIR": str(tmp),
    "LOADER": "bedrock",
    "MC_STDIN": str(tmp / "console.sock"),
    "SLUG": "bd",
})

# BDS/PNX: RCON mati, konsol = stdin.
assert agent.rcon_enabled() is False

if os.name != "posix":
    # Windows: tak ada FIFO — cukup pastikan unit menyambungkan stdin.
    unit = agent.unit_mc_text("bd", tmp, 1280, 1280, 75, "bedrock_server")
    assert f"StandardInput={agent.stdin_fifo()}" in unit, unit
    assert "StandardInputMode=fd" in unit, unit
    java_unit = agent.unit_mc_text("srv", tmp, 1024, 1024, 100, "server.jar")
    assert "StandardInput=" not in java_unit, java_unit
    print("OK unit stdin BDS (Windows: tanpa uji FIFO)")
    raise SystemExit(0)

# FIFO dibuat sekali, lalu perintah sampai ke pembaca di ujung lain.
agent.stdin_open()
fifo = agent.stdin_fifo()
assert fifo.exists(), fifo
agent.stdin_open()  # panggilan kedua tidak boleh meledak

import os  # noqa: E402
import threading  # noqa: E402

got: list[str] = []
ready = threading.Event()


def reader() -> None:
    fd = os.open(fifo, os.O_RDONLY | os.O_NONBLOCK)  # siap tanpa penulis
    ready.set()
    with os.fdopen(fd, encoding="utf-8") as fh:
        # FIFO tanpa penulis memberi EOF; ulangi sampai penulis pertama tiba.
        while True:
            line = fh.readline()
            if line:
                got.append(line.rstrip("\n"))
                continue
            if done.wait(0.05):
                return


done = threading.Event()


t = threading.Thread(target=reader, daemon=True)
t.start()

# Penulis non-blok gagal ENXIO selama belum ada pembaca; itu wajar pada FIFO
# yang dibuat systemd/agent lebih dulu daripada server.
for _ in range(200):
    if ready.wait(0.05):
        break
    try:
        agent.console_send("list")
        break
    except ValueError:
        pass
assert ready.is_set(), "pembaca FIFO tidak pernah siap"

assert agent.console_send("list") == ""
assert agent.console_send("say halo") == ""
time.sleep(0.3)
done.set()
t.join(3)
assert got == ["list", "say halo"], got

# unit systemd harus menyambungkan FIFO itu sebagai stdin, bukan /dev/null.
unit = agent.unit_mc_text("bd", tmp, 1280, 1280, 75, "bedrock_server")
assert f"StandardInput={fifo}" in unit, unit
assert "StandardInputMode=fd" in unit, unit
# Java tidak boleh dapat baris itu (stdin-nya tidak dipakai panel).
java_unit = agent.unit_mc_text("srv", tmp, 1024, 1024, 100, "server.jar")
assert "StandardInput=" not in java_unit, java_unit

print("OK konsol stdin BDS")