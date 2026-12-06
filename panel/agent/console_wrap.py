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

# O_RDWR pada FIFO tidak pernah memblokir (buka O_RDONLY menggantung sampai ada
# penulis). Proses ini sekaligus memegang ujung tulis, jadi BDS tidak pernah
# menerima EOF dan tetap hidup meski panel belum mengirim satu perintah pun.
fd = os.open(fifo, os.O_RDWR)
os.dup2(fd, 0)
os.close(fd)
os.execvp(sys.argv[1], sys.argv[1:])