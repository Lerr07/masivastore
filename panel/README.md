# mc-dash-next

Panel MC Manager versi Next.js: dashboard, detail server (8 tab), tambah agent,
hapus server, dan wizard pembuatan server. Panel Python lama (`../mc-dash/`) tetap
utuh dan masih bisa dipakai — cutover ada di [`deploy/CUTOVER.md`](deploy/CUTOVER.md).

## Menjalankan

```bash
npm ci
npm run dev        # http://localhost:3100
# atau
npm run build && npm start
```

Port 3100 (bukan 8080) supaya bisa jalan berdampingan dengan `manager.py` lama.

## Konfigurasi

| Env | Default | Arti |
|---|---|---|
| `MC_DATA_DIR` | `./data` | folder database SQLite (`mc-dash.db`) |
| `MC_LEGACY_DIR` | `../mc-dash` | sumber seed `servers.json`/`hosts.json` saat DB masih kosong |
| `MC_AGENT_SOURCE` | `../mc-dash/agent.py` | `agent.py` yang dikirim ke host baru lewat SSH |

## Arsitektur

```
Browser ──► Next.js (UI + route handlers, Node runtime)
                │
                ├── SQLite (data/mc-dash.db)   ← registry, jobs, audit
                └── agent.py :8090 per host    ← systemctl, RCON, filesystem
```

`agent.py` **tidak** diport: dia yang punya akses root ke tiap LXC, dan tetap Python stdlib.

## Peta file

- `COMPONENTS.md` — inventaris komponen, peta state lama → pemilik baru, status endpoint.
- `lib/db.ts` — satu-satunya penulis state (SQLite via `node:sqlite`, tanpa dependensi native).
- `lib/agent.ts` — satu-satunya pintu ke agent (header token, timeout, error).
- `lib/provision.ts` — provisioning sebagai job latar belakang.
- `lib/ssh.ts` — pasang/verifikasi agent lewat SSH + `sshpass`.
- `components/providers/ServersProvider.tsx` — pengganti global `SERVERS`.
- `deploy/` — unit systemd, contoh env, prosedur cutover.

## Aturan yang tidak boleh dilanggar

1. Token agent tidak pernah sampai ke browser (`toPublic()`).
2. Satu endpoint = satu hook; jangan bikin poller kedua untuk data yang sama.
3. Angka tak diketahui = `—`.
4. Semua route Node runtime — `fs`, `child_process`, `node:sqlite`, dan streaming butuh itu.
5. Aksi destruktif (stop, purge, hapus backup/mod) selalu dikonfirmasi dan masuk tabel `audit`.
6. `agent.py` tetap Python stdlib di tiap host.
