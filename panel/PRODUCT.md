# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 (App Router, Node runtime) di :8080, self-hosted di LXC yang sama dengan server
Minecraft. State panel di SQLite lewat `node:sqlite` (bawaan Node ≥ 22, tanpa dependensi native);
registry lama (`servers.json`) di-seed sekali saat start pertama. Per-host Python agents
(`agent.py`, port 8090) tetap stdlib-only dan tidak diport — mereka yang punya akses
`systemctl`, RCON, dan filesystem.

Panel Python lama (`manager.py` + `index.html` satu berkas) masih terpasang tapi nonaktif:
`systemctl disable --now mc-dash` adalah rollback satu perintah.

## Users

Farrel, a homelab operator running Minecraft servers for friends on a LAN (Proxmox LXC). Primary
scene: desktop browser on the LAN, often at night; occasional phone check-in. Job: see at a glance
whether each server is alive and healthy, act (start/stop/backup/console), and stand up a new
server on another machine without touching SSH by hand.

## Product Purpose

One dashboard that manages every Minecraft server and every agent machine in the house: status,
players, TPS, RAM, backups, mods, version changes, and guided provisioning of a brand-new server on
a target host. Success = the operator can answer "is everything fine?" in seconds and complete
routine actions without leaving the page.

## Positioning

Agent-per-host architecture with a stateless panel: any machine running `agent.py` becomes
manageable, and the same panel can provision a new server (and its own agent unit) on a target box
over SSH.

## Operating Context

- Servers live in `/opt/mc-servers/<slug>`; hand-installed servers elsewhere.
- Agents authenticate with `X-Agent-Token`; the panel never sends that token to the browser.
- Provisioning downloads jars/mods from Modrinth, PaperMC, Fabric meta, Mojang; it takes minutes,
  so it runs as a background **job** (SQLite `jobs`) and reports phase progress, not just elapsed time.
- Language is Indonesian; terminology keeps English technical nouns (agent, backup, mod, jar, systemd).

## Capabilities and Constraints

- Views: Dashboard, Servers, server detail (console/players/mods/backups/resource/settings/files/version),
  Mods/Plugins search, Backups, Buat server wizard (7 steps), Tambah agent.
- Per-server resources: the detail page edits JVM heap (`-Xmx`) and the systemd `MemoryMax` cap for
  one server; changes land in the unit file and apply on the next start, or immediately with an
  explicit restart.
- Live data: full status polls every 5s; CPU/RAM/TPS/players every 1s through a light `/metrics`
  endpoint (~160 bytes, no log, no `systemctl` spawn on the hot path).
- Destructive actions (stop, purge, delete backup/mod) must stay explicitly confirmed and are
  recorded in an `audit` table.
- Constraints: offline LAN (no external CDN), Node ≥ 22 on the panel host, one long-lived Node
  process (not serverless — agents live on private IPs and provisioning needs SSH + `sshpass`).
- Known gap: the panel has **no authentication** yet; it is LAN-only by design until that changes.

## Evidence on Hand

- Real data in this deployment: three registered agents (192.168.1.45, .61, .62); Fabric servers
  `Purbalingga` (26.3) and `iamkampus` (26.3, 11 mods, nightly backups) and a Bedrock box.
- No marketing claims, no fabricated metrics; empty and unreachable states are shown honestly.

## Product Principles

1. Status first: the operator's first question is "is it alive and healthy?" — answer it above everything else.
2. Never invent data; an unknown value is `—`, not a plausible number.
3. Destructive actions are explicit and separated from routine ones.
4. Dense but calm: real tables and numbers over decorative cards.
5. Long operations report progress, not just elapsed time.

## Accessibility & Inclusion

Keyboard reachable controls with visible focus; status is always colour plus text, never colour
alone; body text meets WCAG AA in both themes.
