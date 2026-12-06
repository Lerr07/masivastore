"""Bungkus perintah server agar stdin-nya = FIFO konsol panel.

BDS 1.26+ tidak punya RCON; satu-satunya jalan mengirim perintah adalah baris
perintah di stdin proses. systemd tidak bisa membuka FIFO sebagai stdin
(StandardInput= FIFO tidak ada di systemd 249), jadi unit memanggil pembungkus
ini: ia membuka FIFO sebagai stdin lalu exec perintah server apa adanya.

`ExecStart=/usr/bin/python3 /opt/mc-dash-next/agent/console_wrap.py <cmd> [args…]`
"""

import os
import sys

fifo = os.environ.get("MC_STDIN", "/run/mc-agent/console.sock")

if not os.path.exists(fifo):
    os.makedirs(os.path.dirname(fifo), exist_ok=True)
    os.mkfifo(fifo, 0o600)

fd = os.open(fifo, os.O_RDONLY)  # blocks sampai panel menulis perintah pertama
os.dup2(fd, 0)
os.close(fd)
os.execvp(sys.argv[1], sys.argv[1:])