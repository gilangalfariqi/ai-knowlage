# PROJECT BRIEF: AI Knowledge
Aplikasi lokal (local-first) yang menjadi "otak konteks" untuk AI coding agent: menyimpan pengetahuan,
mengindeks repo, memutuskan seberapa banyak konteks yang perlu dibaca agent, dan menjembatani
Claude Desktop (perencana) dengan Antigravity (eksekutor) lewat MCP.

## 0. Aturan kerja untuk agent (WAJIB)
1. Baca brief ini sekali sampai habis. Kerjakan SATU fase per sesi (lihat bagian 16).
2. Awal setiap fase, tulis `docs/plans/phase-N.md`: file yang dibuat/diubah, dependency baru + alasan,
   risiko, dan cara verifikasi. Baru setelah itu coding. Berhenti di akhir fase untuk review user.
3. Jangan menebak hal eksternal (API/SDK, lokasi file konfigurasi tool, format paket). Cek dokumentasi
   resmi versi terbaru, catat hasilnya di `docs/adapters/*.md`. Kalau masih ragu: tanya user, jangan mengarang.
4. Sebelum menyatakan selesai: `pnpm typecheck && pnpm lint && pnpm test` hijau, plus jalankan skenario manual fase itu.
5. Hemat token: jangan membaca seluruh repo. Pakai pencarian terarah dan baca per file/range.
   Begitu router project ini sudah jalan (Fase 3), pakai untuk mengerjakan repo ini sendiri (dogfooding).
6. Dependency seminimal mungkin. Setiap dependency baru harus dijustifikasi di rencana fase.
7. Commit kecil dan bermakna (conventional commits). Jangan menyentuh file di luar folder project kecuali
   `~/.ai-knowledge/` dan folder project yang didaftarkan user.
8. Bahasa: kode, identifier, commit, dan dokumentasi teknis dalam English. Teks UI dalam Bahasa Indonesia,
   dipusatkan di satu file (`apps/ui/src/i18n/id.ts`) agar mudah diganti.
9. Jangan pernah mencetak, mengindeks, atau menyimpan secret (lihat bagian 14).

## 1. Tujuan
- Mengurangi token dan jumlah langkah agent per tugas TANPA menurunkan tingkat keberhasilan.
- Konsistensi (aturan, konvensi, keputusan arsitektur) dan keberlanjutan (docs tidak basi).
- Semua fitur inti berjalan offline tanpa API key.

## 2. Pengguna dan alur kerja
Satu developer (user) memakai dua tool:
- **Claude Desktop** = perencana: brainstorming, PRD, riset, review. Tidak mengakses repo langsung.
  Ia memakai AI Knowledge lewat MCP (stdio) untuk membaca konteks project dan MENYIMPAN hasil pikirannya ke Inbox.
- **Antigravity (IDE)** = eksekutor: coding penuh. Memakai AI Knowledge lewat MCP (HTTP localhost),
  rules (`AGENTS.md`), skill, dan workflow.
Alur: Claude Desktop → `save_brief`/`propose_entry` → Inbox → user approve di UI →
Antigravity jalankan workflow `/ctx <tugas>` → coding → workflow `/wrap` mengirim pelajaran ke Inbox → user review.

## 3. Prinsip dan non-goals
Prinsip:
1. Markdown = sumber kebenaran. SQLite = cache turunan yang bisa dibangun ulang (`aik reindex`).
2. Router deterministik, tanpa LLM di jalur default (nol token). LLM lokal hanya fallback opsional, default OFF.
3. Fail-open: jika daemon mati, agent tetap bisa bekerja; tidak ada yang boleh memblokir kerja.
4. Mulai murah, eskalasi bila ada bukti konteks kurang.
5. Tidak ada penulisan otomatis ke dokumen kanonik. Semua usulan lewat Inbox + approval manusia.
6. Setiap keputusan router bisa dijelaskan (`reason`).
Non-goals (jangan dibangun): cloud/multi-user/auth akun, sinkronisasi dua arah dengan memori bawaan Antigravity,
dukungan tool lain (Cursor/Codex/Claude Code) di MVP, hooks, web search buatan sendiri (agent memakai tool web miliknya),
LLM di jalur default router.

## 4. Stack (keputusan final, kecuali disebut verifikasi)
- Node.js LTS terbaru, TypeScript strict, pnpm workspaces, vitest, eslint + prettier, zod untuk semua skema.
- Daemon: Hono (atau Fastify jika ada alasan kuat), bind 127.0.0.1 saja. Port default 4317, bisa diubah.
- MCP: SDK TypeScript resmi + spesifikasi MCP stabil terbaru (verifikasi versi). Jangan menulis protokol sendiri.
  Urutan `tools/list` HARUS deterministik (membantu caching). Tool name stabil.
- DB: better-sqlite3 (FTS5) + paket `sqlite-vec`. Jika sqlite-vec gagal dimuat, degradasi ke FTS5 + symbol (jangan crash).
- Parsing kode: web-tree-sitter + grammar wasm. Bahasa prioritas: TypeScript/TSX/JavaScript, PHP, Dart. Bahasa lain:
  chunker berbasis baris/heading sebagai fallback.
- Embedding: antarmuka provider (`ollama` | `gemini` | `none`). Default `none` sampai user mengaktifkan.
  Rekomendasi lokal: model embedding via Ollama (mis. nomic-embed-text). Seluruh sistem wajib berfungsi dengan `none`.
- Watcher: chokidar + paket `ignore` (hormati .gitignore). Logging: pino.
- UI: React 19 + Vite + Tailwind + shadcn/ui, TanStack Query, React Router, CodeMirror 6 (editor markdown), recharts.
- Estimasi token: `gpt-tokenizer` atau chars/4; SELALU diberi label "estimasi".

## 5. Struktur monorepo
```
ai-knowledge/
├─ apps/ui/                 # React UI
├─ packages/shared/         # zod schemas + tipe (dipakai API, MCP, UI)
├─ packages/core/           # store, indexer, retrieval, router, policy
├─ packages/daemon/         # HTTP API + MCP (Streamable HTTP) + serve UI statis
├─ packages/mcp-stdio/      # shim stdio → daemon (untuk Claude Desktop, dikemas .mcpb)
├─ packages/generators/     # penulis AGENTS.md, skill, workflow, config MCP
├─ packages/cli/            # perintah `aik`
├─ fixtures/sample-repo/    # repo kecil (TS + PHP) untuk test & eval
├─ eval/                    # tugas benchmark router (yaml) + runner
├─ docs/{plans,adapters,decisions}/
└─ PROJECT_BRIEF.md → docs/PROJECT_BRIEF.md
```
CLI: `aik init`, `aik project add <path>`, `aik index [--watch]`, `aik reindex`, `aik route "<tugas>" --project X`,
`aik serve`, `aik mcp-stdio`, `aik generate <project> [--dry-run]`, `aik doctor`, `aik eval`.

## 6. Penyimpanan data
- Vault pengetahuan (Markdown, repo Git, default `~/ai-knowledge-vault/`): `concepts/`, `conventions/`, `architecture/adr/`,
  `playbooks/`, `prompts/`, `projects/<nama>/` (brief, catatan khusus project), `deps/<paket>@<versi>.md`.
- Per project terdaftar: `<project>/.ai-knowledge/policy.yaml` (boleh di-commit) menimpa default.
- State: `~/.ai-knowledge/{index.db, config.json, token}` (index.db bisa dibuang dan dibangun ulang).
- Frontmatter dokumen: `title, type(concept|convention|adr|playbook|prompt|dep|note), tags[], read_when,
  status(draft|active|deprecated), owner, last_reviewed, sources[]`. Setiap dokumen diawali TL;DR 3-5 baris.
- Tabel SQLite (migrasi SQL berurutan): `projects, files, chunks, symbols, edges(import graph), docs, doc_chunks,
  chunks_fts, docs_fts, chunks_vec(opsional), inbox, briefs, web_cache, router_log, mcp_calls, jobs, settings`.
  `router_log`: ts, client, project, task_excerpt (maks 200 char), level, plan_json, est_tokens, baseline_tokens, escalated_from.
  `mcp_calls`: ts, client, tool, plan_id (nullable), est_tokens_out.

## 7. Indexer dan retrieval
- Pipeline: scan (hormati .gitignore + deny-list secret) → hash isi → parse symbol (tree-sitter) → chunk → FTS →
  embedding (jika aktif) → import graph. Reindex inkremental berbasis hash; hapus data file yang hilang.
- Chunking kode: per symbol (fungsi/kelas/metode); chunk > ~500 token dipecah per blok. Dokumen: per heading.
- Repo map: pohon file + signature symbol, diurutkan berdasar sentralitas import graph, dipotong sesuai `max_tokens`.
- Hybrid search: gabungkan BM25 (FTS5), vektor (jika ada), dan exact match nama symbol dengan RRF (k=60).
- Target performa (bukan jaminan): index 5.000 file < 60 detik tanpa embedding; reindex 1 file < 2 detik; `route_context` p95 < 150 ms.

## 8. Context Router (inti produk)
Input: `task` (teks), `project`, hints opsional (`files[]`, `stack_trace`), `client` (profil agent).
Langkah (deterministik): (1) ekstrak sinyal → (2) cocokkan rule berurutan di policy (first match wins) →
(3) bangun rencana via retrieval → (4) putuskan web → (5) hitung budget → (6) tulis `router_log` → (7) kembalikan rencana.
Sinyal: `explicit_paths` (diverifikasi ke index), `symbols` (cocok ke tabel symbols), `stack_trace` (pola JS/TS, PHP, Python, Dart),
`error_strings`, `task_type` (bug|feature|refactor|question|review|deploy|docs|migration|audit|onboarding; aturan keyword ID+EN),
`scope` (single_file|single_module|cross_module|repo_wide), `freshness_terms` (terbaru, latest, deprecated, versi, breaking, CVE),
`dependency_mentions` (dicocokkan ke lockfile), `index_fresh`, `repo_size`.

Level:
| Level | Kapan (default) | Yang diberikan |
|---|---|---|
| L0 | task_type=question tanpa symbol/path project | hanya dokumen knowledge relevan |
| L1 | ada stack_trace, atau explicit_paths≥1, atau symbols ter-resolve ≤3 | file/range/symbol tersebut + import langsung + test terkait |
| L2 | default (fitur disebut, lokasi tak jelas) | top-k hasil hybrid (chunk), bukan file utuh |
| L3 | scope=cross_module | repo map + tetangga di import graph |
| L4 | scope=repo_wide atau task_type∈{migration,audit,onboarding} | repo map + ringkasan modul; `needs_confirmation=true` (agent WAJIB tanya user) |

Web: `needed=true` bila ada freshness_terms, atau versi dependency di lockfile tidak punya docs tersimpan, atau error string
tidak ditemukan di repo/knowledge. Cek `web_cache`/`deps/` DULU; bila cocok → `needed=false` + `cache_hits`.
Router TIDAK melakukan web search; ia hanya memutuskan. Agent memakai tool web miliknya lalu menyimpan ringkasannya via `web_cache_put`.

Skema rencana (zod, di `packages/shared`):
```json
{
  "plan_id": "pl_xxx",
  "level": "L2",
  "reason": "fitur 'checkout WhatsApp' disebut tanpa path",
  "signals": { "task_type": "feature", "scope": "single_module", "explicit_paths": [], "symbols": [] },
  "read": [{ "path": "src/features/checkout/CheckoutForm.tsx", "ranges": [[10, 80]], "why": "match symbol" }],
  "knowledge": [{ "doc": "conventions/api.md", "section": "Errors", "why": "tugas menyentuh API" }],
  "skip": ["node_modules/**", "dist/**"],
  "web": { "needed": false, "reason": null, "cache_hits": [] },
  "budget_tokens": 20000,
  "estimated_tokens": 7400,
  "needs_confirmation": false,
  "escalate_if": ["symbol tidak ditemukan", "test gagal karena import/konteks kurang"]
}
```
`escalate_context(plan_id, reason)` → rencana level berikutnya (L1→L2→L3→L4). Tidak pernah melompat ke L4 tanpa `needs_confirmation`.
`plan_id` adalah handle eksplisit; agent mengirimkannya di panggilan berikutnya agar telemetri bisa dikelompokkan
(protokol MCP stateless, jangan bergantung pada session).

`policy.yaml` default (divalidasi zod, bisa ditimpa per project, diedit lewat UI):
```yaml
profiles:
  antigravity: { budget_tokens: 20000, max_file_tokens: 4000 }
  claude-desktop: { budget_tokens: 8000, max_file_tokens: 2000 }
rules:                        # urut, first match wins
  - { name: pure-question,  when: { task_type: question, no_project_symbols: true }, level: L0 }
  - { name: has-trace,      when: { has_stack_trace: true },                          level: L1 }
  - { name: explicit-path,  when: { explicit_paths_min: 1 },                          level: L1 }
  - { name: repo-wide,      when: { scope: repo_wide },                               level: L4 }
  - { name: audit-migrate,  when: { task_type_in: [migration, audit, onboarding] },   level: L4 }
  - { name: cross-module,   when: { scope: cross_module },                            level: L3 }
default_level: L2
web:
  triggers: [freshness_terms, missing_dep_docs, unknown_error]
  cache_ttl_days: 30
  allow_domains: []           # kosong = agent bebas; isi untuk membatasi (saran saja)
full_scan: { confirm: true }
```

## 9. MCP server
Transport: Streamable HTTP di daemon (untuk Antigravity) dan stdio via `packages/mcp-stdio` (untuk Claude Desktop).
Deskripsi tool ditulis dalam English dan imperatif, karena menentukan kepatuhan agent. Contoh `route_context`:
"Call this FIRST for any coding task in a registered project, before reading or searching multiple files. Returns a plan of what to read."
| Tool | Fungsi | Klien |
|---|---|---|
| `route_context(task, project, hints?)` | rencana baca (skema bagian 8) | Antigravity |
| `escalate_context(plan_id, reason)` | naik satu level | Antigravity |
| `read_range(project, path, symbol? \| start,end, context_lines?, plan_id?)` | baca bagian file + signature pembungkus, dipotong `max_file_tokens` | Antigravity |
| `repo_map(project, scope?, max_tokens?, plan_id?)` | peta repo ber-signature | keduanya |
| `search_code(project, query, limit?, plan_id?)` | hybrid search kode | Antigravity |
| `search_knowledge(query, filters?, limit?)` | hybrid search dokumen | keduanya |
| `get_doc(id\|path, section?)` | isi dokumen/section | keduanya |
| `get_brief(id)` / `list_briefs(project)` | baca brief | keduanya |
| `save_brief(project, title, body_md, acceptance[])` | simpan brief → Inbox | Claude Desktop |
| `propose_entry(type, title, body_md, tags[], sources[], project?)` | usulan dokumen → Inbox | keduanya |
| `web_cache_get(url\|query)` / `web_cache_put(url, title, summary, source)` | cache hasil web (tandai UNTRUSTED, masuk Inbox) | keduanya |
Tidak ada tool yang meng-approve, menghapus, atau menulis langsung ke dokumen kanonik. Output tool yang berasal dari web
diberi penanda `[UNTRUSTED WEB CONTENT]`. Setiap panggilan dicatat ke `mcp_calls`.

## 10. Generators dan adapter
Semua penulisan ke project user: preview diff di UI dulu, hanya di dalam blok terkelola
(`<!-- ai-knowledge:begin -->` … `<!-- ai-knowledge:end -->`), backup sebelum menimpa, bisa `--dry-run`.
- `AGENTS.md` (kanonik, dibaca Antigravity): blok "Routing konteks (WAJIB)": (1) panggil `route_context` sebelum
  membaca banyak file/mencari di repo, (2) ikuti `read`, jangan buka `skip`, (3) bila konteks kurang panggil
  `escalate_context`, jangan scan seluruh repo, (4) cari web hanya bila `web.needed`, (5) bila `needs_confirmation`, tanya user.
  Sertakan perintah build/test/lint project dan peta folder singkat hasil repo map. Maks ~150 baris total.
- Skill `ai-knowledge-router/SKILL.md`: deskripsi spesifik ("use at the start of ANY coding task: bug fix, feature, refactor,
  review, in a registered project, before reading or searching files"); isi: langkah memakai tool di atas.
- Workflow `/ctx <tugas>` (memanggil `route_context` + `get_brief` bila ada, lalu mengikuti rencana) dan `/wrap`
  (merangkum pelajaran, memanggil `propose_entry`).
- Konfigurasi MCP untuk Antigravity (`serverUrl` ke daemon) dan paket `.mcpb` untuk Claude Desktop (manifest, shim stdio).
- LOKASI FILE ANTIGRAVITY (rules, skill, workflow, mcp config) DAN FORMAT .mcpb BELUM PASTI. Fase 0 wajib memverifikasi
  ke dokumentasi resmi + uji nyata, menyimpannya di `docs/adapters/antigravity.md` dan `claude-desktop.md`, dan menjadikan
  path bisa dikonfigurasi (`adapters.antigravity.paths`). Jangan menebak.
- Adapter Health (`aik doctor` + halaman UI): daemon hidup? MCP terjangkau dari klien? rules/skill/workflow terdeteksi
  dan up-to-date? versi spec MCP cocok?

## 11. Web cache dan docs dependency
- `web_cache`: url, judul, ringkasan, sumber, tanggal, TTL, status(`untrusted`|`approved`). Tidak pernah auto-promote ke vault.
- Docs dependency terpin ke versi di lockfile (composer.lock, package-lock/pnpm-lock, pubspec.lock): tersimpan di `deps/<paket>@<versi>.md`
  setelah di-approve. Perubahan lockfile → tandai dokumen dependency yang perlu refresh.

## 12. Automasi (daemon `jobs`)
Watcher → reindex inkremental; post-commit/post-merge git hook opsional (dipasang atas persetujuan user) → update repo map + deteksi drift
(dokumen menyebut file/symbol yang sudah tidak ada); lockfile berubah → flag docs dependency; generator
sinkron saat policy/dokumen berubah; guard ukuran (dokumen > ~300 baris, AGENTS.md > ~150 baris → peringatan);
digest mingguan (dokumen basi > 90 hari, tak pernah dipakai, rule yang sering dieskalasi).

## 13. UI/UX (desktop-first, localhost)
Prinsip: setiap keputusan router punya "Kenapa?"; semua perubahan ke repo lewat preview diff; Ctrl/Cmd+K; dark/light mode;
empty state, skeleton loader, dan pesan error yang jelas; kerja penuh offline; hindari tampilan template generik.
Halaman: **Dashboard** (estimasi token dihemat, sebaran level L0-L4/web, kesegaran index, orphan-call rate),
**Projects** (daftar, status index, penampil repo map), **Knowledge** (browse/edit markdown, tag, `read_when`, token per dokumen),
**Router Playground** (tempel tugas → rencana + alasan + estimasi token, tanpa agent), **Policy** (editor visual + test case),
**Handoff** (Inbox: brief/usulan dari Claude Desktop & `/wrap`, approve/reject/edit; daftar brief), **Sessions** (log router: rencana vs panggilan
setelahnya, eskalasi), **Web Cache**, **Automation** (job, digest), **Adapter Health**.
"Token dihemat" = baseline (estimasi token bila agent membuka file utuh yang cocok) − token yang benar-benar disajikan. Wajib diberi label estimasi.

## 14. Keamanan
- Bind 127.0.0.1. Validasi header `Origin` (tolak 403 bila tidak valid). Endpoint tulis butuh bearer token dari `~/.ai-knowledge/token` (permission 600).
- Semua pembacaan file harus lolos `realpath` di dalam root project terdaftar (cegah path traversal).
- Deny-list indeks: `.env*`, `*.pem`, `*.key`, `id_rsa*`, `credentials*`, `*secret*`, folder `.git`, `node_modules`, `vendor`, `build`, `dist`,
  plus .gitignore. Pindai pola secret umum; chunk yang terdeteksi memuat secret dibuang dan dihitung di laporan.
- Konten web = data tidak tepercaya (risiko prompt injection): simpan terpisah, tandai, jangan pernah dieksekusi/di-auto-promote.
- Daemon tidak menjalankan shell dari input pengguna/agent. Tidak ada telemetri keluar.

## 15. Telemetri dan evaluasi
- `eval/tasks/*.yaml` (minimal 20 tugas; gabungan TS dan PHP di fixture): `task`, `expected_level`, `must_include[]`, `must_not_include[]`, `web_expected`.
- `aik eval` melaporkan: akurasi level, recall/precision himpunan file vs gold, estimasi token, tingkat eskalasi.
- Metrik operasional (UI): token per tugas (estimasi), langkah per tugas, persentase panggilan tool yang membawa `plan_id` (kebalikannya = orphan-call rate,
  indikator agent melewati router), jumlah eskalasi.
- Baseline manual dicatat di Fase 0 (5 tugas tipikal tanpa AI Knowledge) agar klaim hemat bisa dibandingkan.

## 16. Fase dan Definition of Done
**Fase 0: Fondasi + spike.** Skeleton monorepo, CI lokal (typecheck/lint/test), `fixtures/sample-repo`, server MCP dummy
(`route_context` stub + `save_brief` stub) di HTTP dan stdio, diuji dengan klien SDK. Verifikasi nyata di Antigravity dan Claude Desktop,
hasil di `docs/adapters/*.md` + `docs/spike-report.md` (lokasi file, perilaku agent, konsistensi pemanggilan tool pada 10 prompt uji).
DoD: dua klien bisa memanggil tool dummy; laporan spike lengkap; daftar hal yang berbeda dari asumsi brief.
**Fase 1: Store + indexer + CLI.** Migrasi DB, scan/parse/chunk, symbol, import graph, repo map, reindex inkremental, watcher, deny-list secret.
DoD: `aik index` pada fixture dan 1 repo nyata; target performa bagian 7 dicek; test secret-skipping dan path traversal.
**Fase 2: Knowledge + MCP.** Vault markdown + frontmatter validator, hybrid search (FTS + symbol; vektor belum), tool MCP baca,
shim stdio + paket `.mcpb`. DoD: Claude Desktop bisa `search_knowledge`/`get_doc`/`repo_map`; urutan `tools/list` deterministik (ada test).
**Fase 3: Router + generators.** Sinyal, policy engine, `route_context`/`escalate_context`/`read_range`, `plan_id`, router_log, generator
AGENTS.md/skill/workflow/config MCP (dengan preview diff dan blok terkelola), `aik eval` + 20 tugas. DoD: akurasi level ≥ 85% pada eval,
test untuk setiap rule, adapter terpasang di 1 project nyata dan `/ctx` berjalan di Antigravity.
**Fase 4: UI MVP.** Dashboard, Projects, Knowledge, Router Playground, Policy, Handoff/Inbox, Adapter Health. DoD: semua alur bagian 2
bisa dijalankan dari UI; tes e2e untuk alur Inbox dan Playground.
**Fase 5: Embedding + web cache + docs dependency.** Provider embedding (ollama/gemini/none), vektor + RRF, web_cache + approval,
docs dependency dari lockfile. DoD: hasil eval tidak turun saat provider=none; embedding bisa dimatikan tanpa error.
**Fase 6: Automasi + hardening + evaluasi akhir.** Jobs (bagian 12), digest, sesi/telemetri, guard ukuran, perbandingan dengan baseline Fase 0,
packaging (`npx`), dokumentasi pemakaian. DoD: laporan perbandingan token/langkah vs baseline, daftar risiko tersisa.

## 17. Wajib diverifikasi (jangan menebak)
Spesifikasi dan versi SDK MCP terbaru; lokasi rules/skill/workflow/MCP config Antigravity pada versi terpasang; format manifest `.mcpb` dan
cara pasang di Claude Desktop; kompatibilitas sqlite-vec dengan better-sqlite3 di OS user; sumber grammar tree-sitter yang terawat.

## 18. Format laporan akhir fase
Maksimal 1 halaman: (1) apa yang dibangun, (2) cara verifikasi + hasilnya (angka), (3) deviasi dari brief + alasan, (4) masalah terbuka,
(5) pertanyaan untuk user, (6) usulan langkah fase berikutnya.