# Struktur komponen

Kontrak kerja untuk port `index.html` (2115 baris) ke Next.js. Aturannya dulu, komponennya
menyusul — supaya penambahan view tidak mengembalikan pola lama.

## Tiga aturan yang menggantikan pola lama

| Pola lama | Pengganti | Kenapa |
|---|---|---|
| `let VIEW`, `CUR`, `TAB`, `Q`, `SERVERS`, `W`, `PSEL`, `RES`, `SET_ID`, `PROV` (26 global) | URL + state lokal komponen + provider | Global mutable membuat refresh 5 detik menimpa tab yang sedang diedit |
| 63 × `innerHTML = '…'` + `esc()` manual | JSX | Escaping otomatis; tidak ada string HTML yang bisa lupa di-escape |
| 40+ `$('x').onclick = …` di top-level | `onClick` di komponen | Tidak ada binding yatim, tidak ada handler yang menumpuk |

Aturan turunan:

1. **Server tidak pernah mengirim token agent ke browser.** `toPublic()` di `lib/registry.ts` membuangnya.
2. **Satu endpoint = satu hook.** `/api/servers` dipoll 5 detik oleh provider, `/metrics` 1 detik oleh `useMetrics`.
   Sidebar dan halaman membaca provider yang sama — tidak ada polling ganda.
3. **Angka tak diketahui = `—`**, tidak pernah `0` atau tebakan (`lib/format.ts`).
4. **Aksi destruktif dikonfirmasi dan dicatat** di tabel `audit`.

## Peta state: global lama → pemilik baru

| Global lama | Pemilik baru |
|---|---|
| `SERVERS` | `ServersProvider` |
| `VIEW`, `CUR`, `TAB` | URL: `/`, `/servers`, `/servers/[id]?tab=` |
| `Q` (pencarian) | `useState` di `app/page.tsx` |
| `hist` (sparkline) | `useState` di `SummaryStrip` |
| `MET_BUSY`, `PROV_BUSY` | guard `busy` di dalam hook |
| `W` (wizard) | `useState` di `components/wizard/NewServerWizard.tsx` |
| `PROV` | baris tabel `jobs` di SQLite + `ProvisionBanner` |
| `SET_ID`, `SET_*` | state form lokal di `SettingsTab` |
| `RES`, `FILES_DIR`, `PSEL` | state lokal tab masing-masing |
| `SERVERS` (tulis), `hosts.json` | tabel `servers` + `hosts` di SQLite |

## Struktur folder

```
app/
  layout.tsx                     shell + provider + banner progres
  page.tsx                       Dashboard
  servers/page.tsx               daftar server + hapus (2 tingkat)
  servers/[id]/page.tsx          detail, 8 tab lewat ?tab=
  mods|backups/page.tsx         pencarian mod & arsip, dengan pemilih server
  new|add/page.tsx               wizard buat server, form tambah agent
  api/servers/route.ts           GET status semua agent, POST daftarkan agent
  api/servers/[id]/route.ts      DELETE (lepas / purge)
  api/server/[id]/[...path]/     proxy + streaming unduhan
  api/hosts/{route,ensure}       daftar mesin, pasang/verifikasi agent via SSH
  api/provision/{route,status}   mulai job + baca progres
  api/audit/route.ts             jejak aksi terakhir
components/
  providers/   ServersProvider, ToastProvider
  shell/       Sidebar, ThemeToggle, Icon, ProvisionBanner
  ui/          Panel, StatusPill, States, PlayerAvatar, ServerSelect
  dashboard/   SummaryStrip, Sparkline, ServerTable, RecentBackups, MachinesPanel
  mods/        ModsPanel (dipakai tab Mods + halaman /mods)
  backups/     BackupsPanel (dipakai tab Backup + halaman /backups)
  detail/      ServerDetail, DetailTabs, ConsolePanel, ActionBar, StatusPanel, InfoPanel,
               PlayersTab, ModsTab, BackupsTab, ResourceTab, SettingsTab, FilesTab, VersionTab
  wizard/      NewServerWizard
lib/
  db.ts              SQLite: skema, seed dari JSON, servers/hosts/jobs/audit
  registry.ts        pembungkus tipis (nama fungsi lama dipertahankan)
  agent.ts           callAgent / streamFromAgent
  provision.ts       runner job provisioning
  ssh.ts             install/update agent, sshRun
  serverProperties.ts grup/label/enum server.properties
  format.ts, api.ts, clipboard.ts, types.ts
hooks/
  usePolling.ts   poller berdenyut (busy guard, visibility, cleanup)
  useMetrics.ts   jalur 1 detik
  useFetch.ts     fetch sekali + reload manual
deploy/
  mc-dash-next.service, mc-dash.env.example, CUTOVER.md
```

## Inventaris komponen

| Komponen | Sumber di `index.html` | Status |
|---|---|---|
| `Sidebar` | `.side` markup + `syncTab()`, `go()` | selesai |
| `ThemeToggle` | `#theme` handler | selesai |
| `SummaryStrip` | `#v-dash .strip` + `updateStrip()` | selesai |
| `Sparkline` | `spark()` | selesai |
| `ServerTable` | `rowFor()`, `updateRow()` | selesai (+ `onDelete`) |
| `StatusPill` | `.st` + `isOn()`, logika `lag` | selesai |
| `RecentBackups` | `loadRecentBackups()` + `renderTasks()` | selesai |
| `MachinesPanel` | `renderHosts()` | selesai |
| `Panel`, `States`, `PhaseNote`, `PlayerAvatar` | `.panel`, `.skel`, `.empty`, `.banner`, `head()` | selesai |
| `Console` | `#t-console`, kirim perintah | selesai |
| `ActionBar` | `#dt-ctrl`, `srvAction()` | selesai |
| `StatusPanel` | panel Status, `updateDetailMetrics()` | selesai |
| `InfoPanel` | panel Info, `renderDetail()` rows | selesai |
| `DetailTabs` | `.tabs` | selesai — tab di URL |
| `PlayersTab` | `renderPlayers()` | selesai |
| `ModsTab` | `loadMods()`, `doSearch()` | selesai |
| `BackupsTab` | `loadBackups()` | selesai |
| `ResourceTab` | `loadResources()` | selesai |
| `SettingsTab` | `loadSettings()`, `setDirty()` | selesai |
| `FilesTab` | `loadFiles()`, `openFile()`, upload | selesai |
| `VersionTab` | `loadVersions()` | selesai |
| `Wizard` (7 langkah) | `wzShow()`, `renderSoft()`, `ensureHost()` | selesai |
| `ProvisionBanner` | `#provb`, `provRender()`, `provPoll()` | selesai |
| `Toast` | `toast()`, `pop()` | selesai |

## API surface

| Endpoint | Padanan `manager.py` | Status |
|---|---|---|
| `GET /api/servers` | `/api/servers` | selesai |
| `POST /api/servers` | `/api/servers` | selesai — verifikasi agent + tolak duplikat |
| `DELETE /api/servers/<id>[?purge=1]` | `DELETE` | selesai — dua tingkat, tercatat di audit |
| `GET /api/hosts` | `/api/hosts` | selesai |
| `POST /api/hosts/ensure` | `/api/hosts/ensure` | selesai — SSH + `sshpass` |
| `GET /api/server/<id>/{status,metrics,mods,backups,versions,properties,files,resources}` | sama | selesai |
| `GET /api/server/<id>/prov/{versions,perfset}` | sama | selesai |
| `GET /api/server/<id>/dl/{file,backup}` | sama | selesai — streaming |
| `POST /api/server/<id>/{action,mods,backups,properties,files,resources,version}` | sama | selesai |
| `POST /api/provision` + `GET /api/provision/status` | blocking 1800 s | selesai — **job** di SQLite |
| `GET /api/audit` | — | baru |

## Yang belum

- **Auth**: panel masih terbuka untuk siapa pun di LAN. Kalau nanti diekspos ke luar, ini wajib.
- **`agent.py`** tetap di `../mc-dash/agent.py` sampai cutover selesai (lihat `deploy/CUTOVER.md`).

## Keputusan yang sudah diambil

1. **Token tidak ikut ke browser.**
2. **SQLite via `node:sqlite`** — tanpa dependensi native, backup = copy satu folder.
3. **URL sebagai state**, bukan variabel global.
4. **Unduhan di-stream**, tidak ditampung di memori.
5. **Semua route Node runtime.**
6. **Provisioning sebagai job**, bukan request blocking.
7. **`mc-heads.net` dihapus** — avatar digambar lokal, jalan offline.
