# Journal de plongée / Diario de buceo — Multi-User Dive Log & Telemetry Platform

> **Full-Stack Dive Platform built with GenAI-assisted engineering** — Invite-only multi-user isolation, automated security & PII gates, Cloudflare edge infrastructure (Workers + D1 + R2 + Static Assets), and an offline-first, bilingual **Web PWA** installable on desktop and Android.

**Journal de plongée / Diario de buceo** is a multi-user scuba diving logbook and telemetry analytics platform built around **FFESSM** standards and multi-brand dive computer imports. It parses binary `.fit` files (Suunto, Garmin), `.uddf`, `.xml` (UDDF & Shearwater XML), `.ssrf` (Subsurface XML/gzip), `.sml` (Suunto DM5), and DAN `.dl7`/`.zxu` files — including automatic `.zip` archive extraction — supports Suunto Cloud API OAuth2/Webhooks, enriches dives with structured logbook metadata in **Cloudflare D1**, archives raw telemetry and PDFs in **Cloudflare R2**, and delivers offline-capable consultation through a responsive, installable **Web PWA**.

---

## Key Capabilities

- **Invite-Only Multi-User Accounts & Strict Data Isolation**
  - **Google Sign-In (OIDC)** with **30-day sliding sessions**, `admin` and `user` roles, and a dedicated bilingual `403 Unauthorized` screen for non-invited accounts.
  - Built-in **Admin User Management** in **Settings** to authorize Google accounts, inspect dive counts and last login dates, disable/re-enable access immediately, or remove invited users.
  - Complete per-user isolation across all D1 tables (`dives`, `dive_sites`, `dive_centers`, `buddies`, `dive_computers`, `gear_items`, `certifications`, `diver_profile`, `user_settings`, `suunto_tokens`, `webauthn_credentials`), per-user R2 storage prefixes (`users/<userId>/...`), and automatic **IndexedDB** cache clearing on sign-out or account switch.
  - Defaults to **French (`fr`)** for new users with full **Spanish (`es`)** parity (including pre-login language switching) and **Metric / Imperial** unit conversion.
- **Multi-Brand Batch Dive File Importer**
  - Batch import in **Settings** for **9 supported brands** (Suunto, Garmin, Shearwater, Mares, Scubapro, Cressi, Aqualung/Apeks, Oceanic/Apple Watch, Subsurface/Universal) with strict per-brand extension filtering (`.fit`, `.sml`, `.uddf`, `.ssrf`, `.xml`, `.dl7`, `.zxu`, `.zip` auto-extraction), confirmation modal, progress indicator, and verified bilingual brand-specific export instructions.
- **Unified Dashboard & Custom SVG Analytics**
  - Hero KPIs (total dives, total underwater time, max/average depth, longest dive, and **SAC/RMV** average excluding incomplete dives) plus a highlighted **Latest Dive** card.
  - Zero-dependency custom SVG charts: **Dives per Month** (gradient column chart), **Accumulated Underwater Hours** (smooth area chart), **Depth Distribution** (`0–12 m`, `12–20 m`, `20–30 m`, `30–40 m`, `40 m+`), **Seasonal Water Temperature** cards, and **Gas Mix** donut chart.
- **FFESSM-Inspired Logbook & Multi-Criteria Filtering**
  - Airy dive cards showing dive number (`N°`), dive site, highlighted date/time pill, duration, and max depth.
  - Collapsible multi-filter panel supporting combined filtering by **depth band** (`≤ 20 m`, `20–40 m`, `> 40 m`), **modality** (Guided, Autonomous, Training), **entry type** (Shore, Boat), **exploration type** (Cave, Wreck, Photo/Bio, Night, or custom), **year**, **gas mix**, and free-text search.
- **Interactive Zoomable Dive Profile & Read-First Detail View**
  - Opens in clean **read-only mode** with top **Edit** toggle and modal confirmation before deleting.
  - Multi-layer SVG dive profile chart with **interactive zoom** (wheel, double-click, pinch-to-zoom, toolbar controls), **1:1 drag-to-pan** when zoomed, axes clamped to exact dive duration, 2D closest-segment projection (`O(log N)` + smooth inspection on steep vertical red ascent-rate alerts), non-overlapping top telemetry bar, and ascent-ordered deco stop (*paliers*) cards with 1-click presets.
  - Structured comfort & mood fields, automatic sequential dive numbering (`log_number`), unified **Site selector** (saved catalog + OpenStreetMap Nominatim geocoding + manual GPS), and auto-saved catalogs for centers, buddies, computers, and gear.
- **Diver Profile & Read-Only FFESSM Synchronization**
  - Dedicated **Profile** (*Profil / Perfil*) tab synced read-only from the official FFESSM `InfoLicencie` page (license metadata, validity, club, insurance, medical certificate / CACI status, and official certifications).
  - Link a license by pasting the FFESSM URL **or** uploading a **QR code screenshot decoded 100% locally in the browser** (`jsqr` + `<canvas>`, image never uploaded or saved); regenerates a crisp vector SVG QR code in R2 for dive-center check-ins.
  - Upload or replace official PDFs for the license and each synced certification (with automatic FFESSM attestation PDF parsing).
- **Underwater Photo Gallery & AI Marine Species Identification**
  - Upload multiple photos per dive with automatic **browser-side WebP compression & thumbnail generation** (`<canvas>`), stored privately per user in Cloudflare R2 (`users/<userId>/photos/<diveId>/...`).
  - Automatic marine fauna & flora detection via **Gemini 3.5 Flash-Lite** (structured JSON output enriched with dive site/country/GPS and depth context), normalized by scientific name with bilingual **FR / ES** common names and human-in-the-loop **confirm / edit / delete / manual add** controls.
  - Dedicated **Species** (*Espèces / Especies*) catalog with accent-insensitive search (FR, ES, scientific name, or site), category filters, sighting KPIs (total sightings, dive count, avg/max depth, first/last seen), site breakdown, photo gallery lightbox, and direct navigation to every dive.
- **Interactive Dive Sites Map, Equipment & Offline Calculators**
  - Fixed OpenStreetMap/Leaflet map with crisp DOM markers, smooth progressive zoom, clickable popups, and expandable per-site dive lists (online & offline).
  - Dedicated **Equipment** (*Équipements / Equipo*) catalog manager (gear, centers, buddies, computers) and offline **Nitrox (MOD / EAD / Best Mix)** and **SAC / RMV** calculators.
- **Cloud-Native + Offline-First Android PWA**
  - Single-origin deployment on **Cloudflare Workers Static Assets** (`/api/*` + SPA bundle) with IndexedDB + Service Worker offline cache (`registerType: 'prompt'` with unsaved-changes guard), edge-to-edge safe-area support, and 3-tier adaptive navigation (mobile bottom bar, tablet rail, desktop sidebar).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend (Web PWA)** | React 19, TypeScript, Vite 6, Tailwind CSS v4, `vite-plugin-pwa` (Workbox), Leaflet, `jsqr` (lazy-loaded), Lucide Icons, self-hosted IBM Plex Sans/Mono |
| **Backend (Edge API)** | Cloudflare Workers (TypeScript), zero-dependency `.fit` binary, `.uddf`/`.ssrf`/Shearwater `.xml`/`.sml`, DAN `.dl7`/`.zxu` & `.zip` parsers, Gemini 3.5 Flash-Lite Vision REST client, Web Crypto HMAC-SHA256 30-day sliding JWT, `uqr` (SVG QR generation) |
| **Storage** | Cloudflare D1 (SQLite with 10 versioned migrations), Cloudflare R2 (per-user telemetry, photos, PDFs & SVG QR archive), IndexedDB (per-user offline read replica) |
| **Testing & Quality** | Vitest (`33` backend + `12` web tests), ESLint, TypeScript strict (`tsc --noEmit`), `pre-commit`, Ruff, Gitleaks, Dependabot, `npm audit` |
| **CI/CD** | GitHub Actions (`security-gates.yml` + `deploy-cloudflare.yml` via Wrangler v4) |

---

## Repository Structure

```text
diving_app/
├── backend/                    # Cloudflare Workers API + D1 + R2 + Static Assets
│   ├── migrations/             # Authorized D1 SQL migrations (0001..0010)
│   ├── src/
│   │   ├── db/                 # Per-user D1 repositories (dives, photos, species, catalogs, users)
│   │   ├── fit/                # Zero-dependency .fit, .uddf/.ssrf/Shearwater .xml/.sml, .dl7/.zxu & .zip parsers
│   │   ├── middleware/         # Multi-user 30-day sliding JWT session & security header middleware
│   │   ├── routes/             # REST API, photos/species, admin user mgmt, Google OAuth & Suunto OAuth
│   │   └── services/           # Ascent-rate/SAC metrics, Gemini Vision species AI, FFESSM & Suunto sync
│   └── tests/                  # Backend unit & integration tests (Vitest, 33 tests)
├── web/                        # React 19 + TypeScript + Vite Web PWA
│   ├── public/                 # PWA icons (SVG, PNG 192/512, maskable)
│   ├── src/
│   │   ├── charts/             # Zoomable DM5-style profile chart & 2D projection geometry
│   │   ├── components/         # AppShell, AuthGate, DashboardCharts, DivePhotosSection, SmartSelect, PwaUpdateBanner
│   │   ├── i18n/               # Complete French (FR) & Spanish (ES) dictionaries
│   │   ├── offline/            # User-isolated IndexedDB offline cache layer
│   │   ├── pages/              # Dashboard, Logbook, DiveDetail, NewDiveChoice, Sites, Species, Profile, GearCerts, Calculators, Settings
│   │   ├── services/           # Network-first API client, filters, calculators, unit converters
│   │   ├── types/              # Shared TypeScript domain models
│   │   └── utils/              # Client-side QR decoder (jsqr) & WebP image compressor
│   └── tests/                  # Web unit tests (Vitest, 12 tests)
├── docs/                       # Living technical & architectural documentation
├── scripts/security/           # Staging-area & tracked-files security/PII gate
├── .github/workflows/          # Security Gates & Cloudflare CI/CD pipelines
├── .gitleaks.toml              # Gitleaks secret & PII detection rules
├── .pre-commit-config.yaml     # Pre-commit hooks & linters
└── coding_agent_development_workflow.md  # Reusable GenAI development standard
```

---

## Security & Quality Gates

This repository enforces automated security and engineering gates before any code reaches `main`:

1. **Pre-commit Hooks ([`.pre-commit-config.yaml`](./.pre-commit-config.yaml)):**
   - Inspects **staged Git index blobs** (`git show :<path>`), not just working-tree files.
   - Blocks `.env` files (except `.env.example`), unauthorized `.sql`/`.db`/`.bak` dumps, private keys/certificates, `.dev.vars`, DB connection strings, hardcoded API tokens, and PII.
   - Runs **Gitleaks**, **Ruff**, **ESLint**, and **TypeScript** checks across both packages.
2. **CI Security Gates ([`security-gates.yml`](./.github/workflows/security-gates.yml)):**
   - Full Git history secret scan with **Gitleaks** (`fetch-depth: 0`) on every push and pull request.
   - Policy/PII verification (`check_staged_security.py --all-tracked`), `pre-commit --all-files`, backend & web unit tests, and `npm audit --omit=dev --audit-level=high`.
3. **Dependency Management ([`dependabot.yml`](./.github/dependabot.yml)):**
   - Monthly grouped minor/patch Dependabot updates for GitHub Actions, `backend/`, and `web/` (ignoring breaking major bumps while keeping immediate security alerts).
4. **Automated Cloudflare CI/CD ([`deploy-cloudflare.yml`](./.github/workflows/deploy-cloudflare.yml)):**
   - Runs only after `security-check` passes on `main`; builds the PWA, runs backend & web tests, applies D1 migrations, and deploys the unified Worker + Static Assets bundle.

---

## Local Development

### Prerequisites

- Node.js `>= 20` (tested on Node 24)
- Python `>= 3.11` (for `pre-commit` and security gate scripts)
- Cloudflare Wrangler CLI (installed locally via `backend/package.json`)

### Setup & Commands

```bash
# 1. Copy environment template (never commit .env or backend/.dev.vars)
cp .env.example .env

# 2. Install pre-commit hooks
pip install pre-commit
pre-commit install

# 3. Install dependencies
cd backend && npm ci
cd ../web && npm ci

# 4. Run full verification (typecheck, lint, tests, build)
cd ../backend && npm run typecheck && npm run lint && npm test
cd ../web && npm run typecheck && npm run lint && npm test && npm run build

# 5. Apply local D1 migrations & start local full-stack preview (http://localhost:8787)
cd ../backend
npx wrangler d1 migrations apply diving-db --local
npx wrangler dev --port 8787
```

---

## Production Deployment (Cloudflare + GitHub Actions)

1. **Create Cloudflare resources:**
   - D1 database (`diving-db`) and R2 bucket (`diving-fit-archive`), updating `database_id` in [`backend/wrangler.toml`](./backend/wrangler.toml).
2. **Configure Worker Secrets** (via `npx wrangler secret put <NAME>` inside `backend/`):
   - Required: `APP_USER_EMAIL` (admin owner), `APP_JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_ORIGIN`.
   - Optional: `GEMINI_API_KEY` (AI marine species identification via Gemini 3.5 Flash-Lite), `ALLOWED_EMAILS` (comma-separated fallback allowlist alongside the D1 `users` table), and Suunto Cloud API secrets (`SUUNTO_CLIENT_ID`, `SUUNTO_CLIENT_SECRET`, `SUUNTO_SUBSCRIPTION_KEY`, `SUUNTO_WEBHOOK_SECRET`).
3. **Enable Automated CI/CD in GitHub (`Settings → Secrets and variables → Actions`):**
   - **Secrets:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
   - **Variable:** `CLOUDFLARE_DEPLOY_ENABLED` = `true`
4. **Google Cloud Console OAuth:**
   - Register `<your-origin>/api/auth/google/callback` as an Authorized Redirect URI (and publish the OAuth consent screen or add invited emails as Test Users).
   - Authorize invited users directly from **Settings → User Management** inside the app.

---

## GenAI-Assisted Engineering Approach

This application was built end-to-end using **Generative AI (agentic coding)** under strict human-in-the-loop governance and automated quality controls (documented in [`coding_agent_development_workflow.md`](./coding_agent_development_workflow.md)):

- **Spec-Driven & Iterative Delivery:** Architecture, database migrations (`0001`–`0010`), binary `.fit` and `.uddf`/`.sml` parsers, multi-user isolation, AI species identification, and UX refinements were specified and verified stage-by-stage in [`docs/TECHNICAL_DOCUMENTATION.md`](./docs/TECHNICAL_DOCUMENTATION.md).
- **Automated Guardrails over Trust:** Every AI-authored change is verified by deterministic local & CI gates — strict TypeScript (`tsc --noEmit`), ESLint, Ruff, Vitest (`41` automated tests), `npm audit`, Gitleaks (staging + full Git history), and a custom PII/security staging gate — with manual human commits (`git commit`/`git push`) controlling every release.
- **Zero-Bloat Engineering:** Core domain pieces (binary `.fit` parser, `.uddf`/`.xml`/`.sml` parser, Web Crypto JWT/WebAuthn auth, zoomable DM5 dive profile chart with 2D projection, and Dashboard SVG analytics) were crafted without heavy third-party libraries to keep the PWA fast and maintainable.

---

## Documentation

For the full system architecture, multi-user isolation model, `.fit` / `.uddf` parsing details, SAC/ascent-rate formulas, database schema evolution (`0001`–`0009`), architectural trade-offs, and stage-by-stage changelog, see [**`docs/TECHNICAL_DOCUMENTATION.md`**](./docs/TECHNICAL_DOCUMENTATION.md).
