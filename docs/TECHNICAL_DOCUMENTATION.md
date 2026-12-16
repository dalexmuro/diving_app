# Technical Documentation

> **Living Document:** This specification reflects the implemented architecture, multi-user isolation model, `.fit` / `.uddf` / `.sml` parsers, FFESSM synchronization, security gates, and verification status of **Journal de plongée / Diario de buceo** — a full-stack dive logbook and telemetry platform engineered end-to-end with **Generative AI (agentic workflows)** under strict human review and automated CI/CD guardrails.

---

## 1. System Architecture

The platform follows a **cloud-source-of-truth, multi-user, offline-capable** architecture hosted on **Cloudflare Workers with Static Assets**, serving both the REST API (`/api/*`) and the responsive **Web PWA** from a single origin (eliminating CORS complexity):

```text
+-----------------------+   .fit/.uddf/.sml / OAuth2   +--------------------------------+
| Dive Computers & Apps | ---------------------------> |  Cloudflare Workers            |
| (Suunto, Garmin,      |                              |  - FIT & UDDF/SML Parsers      |
|  Shearwater, Mares…)  |   Read-only FFESSM Sync      |  - Multi-User Auth (OIDC+FIDO) |
| + FFESSM InfoLicencie | <--------------------------> |  - Per-User Repo & R2 Prefix   |
+-----------------------+                              |  - Static Assets (Web PWA)     |
                                                       +---------------+----------------+
                                                                       |
                                                          SQL (user_id)|  R2 (users/<id>/...)
                                                       +---------------v----------------+
                                                       | Cloudflare D1 (SQLite)         |
                                                       | + Cloudflare R2                |
                                                       +---------------+----------------+
                                                                       |
                                                             Same-Origin HTTPS JSON
                                                       +---------------v----------------+
                                                       |  Web PWA (React 19 + Vite)     |
                                                       |  - Zoomable SVG Profile Chart  |
                                                       |  - Local QR Decoder (jsqr)     |
                                                       |  - User-Isolated IndexedDB/SW  |
                                                       |  - Leaflet OSM + FR / ES       |
                                                       +--------------------------------+
```

### Architectural Principles

1. **Single Source of Truth with Strict Per-User Scoping:** Cloudflare D1 stores all canonical dive records, telemetry samples, dive sites, catalogs (centers, buddies, computers, gear), certifications, diver profiles, and user preferences. Every API request binds `createD1Repository(env.DB, session.userId)` after authentication so cross-user access is structurally impossible.
2. **Non-Destructive Automated Sync:** Suunto webhooks, manual sync runs, and batch file imports are strictly idempotent per user (keyed by `suunto_workout_key` / file SHA-256 `fit_hash`). They insert new dives or populate missing telemetry fields without overwriting user-edited metadata.
3. **Offline Read Availability with User Isolation:** The Web PWA maintains a local IndexedDB + Service Worker cache (with `Cache-Control: no-store, private` on `/api/*` and SW `runtimeCaching` restricted strictly to public OSM map tiles). Signing out or logging in as a different user immediately clears IndexedDB so cached data never leaks across accounts on shared devices.

---

## 2. Multi-Brand Dive Telemetry Parsers

### 2.1 Binary `.fit` Parser (`backend/src/fit/parser.ts`)

Verified against real **Suunto Nautic** `.fit` exports (FIT Protocol `32`, Profile `21176`) and compatible with **Garmin Descent** `.fit` files:

| FIT Global Message | ID | Extracted Data | Notes |
| :--- | :---: | :--- | :--- |
| `file_id` / `device_info` | `0` / `23` | Product (e.g. `"Suunto Nautic"`), battery % at start | Identifies dive computer automatically |
| `session` | `18` | `start_time`, `timestamp` (end), `total_elapsed_time` (ms), `sport` (`53`), `sub_sport` (`46`), `avg_depth` (mm), `max_depth` (mm), `avg_temperature` (°C), `min_temperature` (°C) | Depths stored in **millimeters** (divided by `1000` for meters) |
| `session` Developer Fields | `18` (`206`) | `description` (UTF-8 site name), `dive_number_in_series`, `surface_time` (s), `peak_epoc`, `max_depth` (float m) | Extracted via `field_description` (`206`) + `developer_data_id` (`207`) |
| `record` | `20` | `timestamp` (1 Hz), `temperature` (`f_13`, 1 Hz), `depth` (`f_92`, mm, variable interval) | Depth recorded at change intervals while temperature is 1 Hz |
| `dive_gas` | `259` | `oxygen_content` (%), `helium_content` (%), `status` | Maps to Air (`21% O2`), Nitrox (`>21% O2`), or Trimix (`He > 0%`) |
| `dive_settings` | `258` | `gf_low`, `gf_high` (e.g. `40 / 85`) | Gradient factors stored for technical reference |

### 2.2 Multi-Format XML (`.uddf`, `.ssrf`, Shearwater `.xml`, `.sml`), DAN `.dl7`/`.zxu` & `.zip` Parsers

Zero-dependency parsers supporting single-dive, multi-dive, and `.zip`-archived exports across all 9 supported brands:

- **XML Parser (`backend/src/fit/uddfParser.ts`):** Handles standard **UDDF** (`.uddf`), **Subsurface XML / `.ssrf`** (including gzipped `.ssrf` auto-decompression, `<divesites>`, `<cylinder>`, and `<sample>` telemetry), **Shearwater XML** (`<diveLog>` / `<diveLogRecord>` with automatic Metric/Imperial conversion and GF values), and legacy **Suunto DM5 `.sml`**.
- **DAN DL7 / ZXU Parser (`backend/src/fit/dl7Parser.ts`):** Parses pipe-delimited `ZDH` / `ZDP{...ZDP}` dive files exported by **Aqualung/Apeks DiverLog+** and **Shearwater Cloud** (handling Metric/Imperial headers, fractional-minute sample timestamps, depths, temperatures, and tank pressures).
- **ZIP Archive Extractor (`backend/src/fit/zipExtractor.ts`):** Transparently unpacks stored and deflated `.zip` files (such as **Garmin Connect Web** exports or multi-file batches) using the native Web Streams `DecompressionStream('deflate-raw')` API with entry-count and 50 MB decompression-bomb guards, skipping `__MACOSX/` metadata.
- Computes deterministic per-dive SHA-256 hashes for deduplication and archives raw files in R2 under `users/<userId>/imports/<ext>/<hash>.<ext>`.

### 2.3 Known Telemetry Gaps & Mitigations

- **Tank Pressure (`tank_update` / `tank_summary`):** Absent when diving without a wireless Tank POD. Mitigated via manual start/end pressure inputs with automatic consumed-pressure and SAC calculation.
- **GPS Coordinates:** Not embedded underwater in `.fit` `record` messages. Mitigated via unified site search (saved catalog + OpenStreetMap Nominatim geocoding) and manual Lat/Lng entry on the dive form.
- **Ascent Rate:** Computed dynamically from consecutive depth samples:
  $$\text{Ascent Rate (m/min)} = \frac{\text{depth}_{i-1} - \text{depth}_i}{\Delta t_i / 60}$$
  Segments exceeding the configured threshold (`15 m/min` default) are rendered in **red** on the interactive zoomable dive profile chart and remain smoothly inspectable via 2D closest-segment projection (`interpolateProfilePoint`).

---

## 3. Domain Data Model & Calculations

### 3.1 Database Migrations (`backend/migrations/`)

1. [`0001_init.sql`](../backend/migrations/0001_init.sql): Core tables (`dive_sites`, `dives`, `dive_samples`, `gear_items`, `certifications`, `suunto_tokens`, `webauthn_credentials`, `user_settings`).
2. [`0002_catalogs_and_paliers.sql`](../backend/migrations/0002_catalogs_and_paliers.sql): Catalog tables (`dive_centers`, `buddies`, `dive_computers`), gear `brand`/`model`, `deco_stops_json`, `buddies_json`, `gear_used_json`, and center location/GPS fields.
3. [`0003_ffessm_fields.sql`](../backend/migrations/0003_ffessm_fields.sql): FFESSM logbook fields (`log_number`, `dive_mode`, `tank_config`, `water_env`, `day_period`, `sea_state`, `weather`, `current_strength`).
4. [`0004_dive_types.sql`](../backend/migrations/0004_dive_types.sql): `dive_types_json` storing entry type (`shore` / `boat`) and exploration types (`cave`, `wreck`, `photo_bio`, `night`, or custom values).
5. [`0005_comfort_and_mood.sql`](../backend/migrations/0005_comfort_and_mood.sql): Dedicated `comfort_json` (thermal/equipment comfort tags) and `mood` columns on `dives`.
6. [`0006_certifications_location_and_pdf.sql`](../backend/migrations/0006_certifications_location_and_pdf.sql): `location`, `pdf_r2_key`, and `pdf_filename` on `certifications`.
7. [`0007_diver_profile.sql`](../backend/migrations/0007_diver_profile.sql): `diver_profile` table storing federation license metadata, R2 PDF key, and vector QR SVG key.
8. [`0008_ffessm_sync.sql`](../backend/migrations/0008_ffessm_sync.sql): `ffessm_info_url`, `insurance_valid_until`, `medical_cert_status`, and `last_synced_at` on `diver_profile`.
9. [`0009_multi_user.sql`](../backend/migrations/0009_multi_user.sql): `users` table (`id`, `email`, `role`, `active`, `display_name`, `created_at`, `last_login_at`), `user_id` scoping across all tables (preserving existing owner data under `user_id = 'owner'`), per-user `UNIQUE(user_id, name)` on `dive_centers`/`buddies`/`dive_computers`, and `user_id` primary keys on `user_settings`, `diver_profile`, and `suunto_tokens`.
10. [`0010_photos_and_species.sql`](../backend/migrations/0010_photos_and_species.sql): `dive_photos` (per-user R2 photo & thumbnail metadata + AI status), `species_catalog` (normalized by `scientific_name` with bilingual FR/ES names & taxonomic category), and `dive_species_sightings` (per-user dive/photo sightings with confidence and `confirmed_by_user` human-in-the-loop flag).

### 3.2 Dive Record Fields & Behavior

- **Automatic Dive Numbering:** New manual and imported dives automatically receive the next per-user sequential `log_number` (`MAX(COALESCE(MAX(log_number), 0), COUNT(*)) + 1`) on insert and display it as read-only in the UI.
- **Read-First Detail View:** Opening an existing dive renders a clean read-only summary across 3 soft-blue tinted sections (Location & Dive Center, Basic Information + ascent-ordered Deco Stops with 1-click presets, Complementary Information including Comfort & Mood). Clicking **Edit** unlocks the form; clicking **Delete** requires explicit modal confirmation.
- **Unified Site Workflow:** Dive sites are created/edited strictly within a dive record using a 3-state selector (**Search** saved sites + OSM Nominatim → **Manual** name/lat/lng → **Locked** registered card with Edit/Clear controls).

### 3.3 SAC / RMV Calculation Rule

Surface Air Consumption (**SAC**) is computed per dive only when all required inputs exist (`start_pressure`, `end_pressure`, `tank_volume_liters`, `avg_depth_m`, `duration_min`):
$$\text{SAC (L/min)} = \frac{(\text{P}_{\text{start}} - \text{P}_{\text{end}}) \times \text{V}_{\text{tank}}}{\left(\frac{\text{Depth}_{\text{avg}}}{10} + 1\right) \times \text{Duration}_{\text{min}}}$$
Dives missing pressure or tank volume are **automatically excluded** from the global SAC average.

### 3.4 Navigation & Modules

- **Primary Tabs (3-tier adaptive: single-row 5-tab mobile bottom bar with *More* bottom sheet for secondary/account pages, tablet rail, desktop sidebar):**
  - `Dashboard`: KPI cards, Latest Dive highlight, and custom SVG charts (Dives per Month, Accumulated Hours, FFESSM Depth Distribution `0–12m` / `12–20m` / `20–30m` / `30–40m` / `40m+`, Seasonal Temperature + Gas Donut).
  - `Logbook` (*Carnet / Bitácora*): FFESSM-inspired airy dive cards with collapsible multi-criteria filter panel.
  - `Sites` (*Sites / Sitios*): View-only fixed OpenStreetMap/Leaflet map with DOM markers, smooth zoom, clickable popups, and independently scrollable site cards expanding inline to open dives.
  - `Species` (*Espèces / Especies*): Searchable marine fauna & flora catalog (FR/ES/scientific/site search + category filters), species detail KPIs (sightings, dives, avg/max depth, first/last seen), site breakdown, photo gallery lightbox, and direct dive links.
- **Secondary Sections:**
  - `Equipment` (*Équipements / Equipo* — gear, dive centers, buddies, dive computers) and `Calculators` (Nitrox MOD/EAD/Best Mix & SAC).
  - `Profile` (*Profil / Perfil* — read-only FFESSM license & synced certifications, FFESSM URL or client-side QR screenshot setup via `jsqr`, vector SVG QR display & zoom modal, and license/certification PDF upload & replacement).
  - `Settings` (*Paramètres / Ajustes* — Language FR/ES, Units Metric/Imperial, Ascent threshold, Suunto API Connect/Sync, PWA install, Multi-Brand Batch Importer with brand-specific export instructions, Admin User Management for `admin` role, and Sign Out).

### 3.5 Multi-User Authentication & Localization

- **Primary Identity Provider:** **Google Sign-In (OAuth 2.0 / OIDC)** verified by the Cloudflare Worker against `APP_USER_EMAIL` (always `owner` / `admin`), the D1 `users` table (`active = 1`), and optional `ALLOWED_EMAILS` env fallback, issuing HttpOnly HMAC-SHA256 **30-day sliding session** JWTs (auto-renewed on `GET /api/auth/me` while `active = 1`).
- **Units & Localization:** Canonical **Metric** storage (`m`, `bar`, `°C`, `L`, `kg`) with client-side **Imperial** conversion, **French (`fr`)** default for new users, pre-login language switching persisted in `localStorage`, and 100% key-parity **French (`fr`)** / **Spanish (`es`)** dictionaries verified by unit tests.

---

## 4. Security Architecture & CI/CD

### 4.1 Pre-commit & Staging-Area Gates

Configured in [`.pre-commit-config.yaml`](../.pre-commit-config.yaml) and [`.gitleaks.toml`](../.gitleaks.toml):

- **Staging-Area Inspection:** [`scripts/security/check_staged_security.py`](../scripts/security/check_staged_security.py) reads staged blobs directly from the Git index (`git show :<path>`), blocking:
  - `.env` files (only `.env.example` is permitted) and `.dev.vars`.
  - Unauthorized `.sql`, `.dump`, `.bak`, `.sqlite`, `.db` files (authorized migrations are allowlisted in [`.security/authorized-sql.txt`](../.security/authorized-sql.txt)).
  - Certificates and private keys (`.pem`, `.key`, `.p12`, `.pfx`, `.jks`, `.keystore`, `id_rsa`, etc.).
  - Database connection strings, hardcoded Suunto/Cloudflare/JWT secrets, and potential PII. *(Auto-generated `package-lock.json` files are exempted strictly from the PII email regex while remaining scanned for secrets and connection strings.)*
- **Local Real Data Isolation:** Personal `.fit` / `.pdf` exports and local notes reside in `local-data/` and `notas/` (gitignored).

### 4.2 CI Security Gates & Deployment

- **[`security-gates.yml`](../.github/workflows/security-gates.yml):** Full Git history Gitleaks scan (`fetch-depth: 0`), `check_staged_security.py --all-tracked`, `pre-commit run --all-files`, backend & web unit tests, and `npm audit --omit=dev --audit-level=high`.
- **[`dependabot.yml`](../.github/dependabot.yml):** Monthly grouped minor/patch dependency updates for GitHub Actions and `backend/` / `web/` npm packages (ignoring breaking major bumps; security alerts remain immediate).
- **[`deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml):** Triggered on push to `main`; gated on `security-check` and `vars.CLOUDFLARE_DEPLOY_ENABLED == 'true'`; tests & builds `web/`, tests `backend/`, applies remote D1 migrations, and deploys the unified Worker + Static Assets bundle via Wrangler v4.

---

## 5. Architectural Trade-Offs

| Decision | Chosen Option | Alternatives | Trade-offs & Justification | What Could Change This Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Cloud Backend & Hosting** | Cloudflare Workers + D1 + R2 + Static Assets | Supabase + Vercel, or Self-hosted VPS (Docker + Postgres) | Zero-cost free tier, global edge latency, single-origin `/api/*` + SPA eliminates CORS, and one deployment unit. Trade-off: D1 Free tier daily write quota (100k writes/day), mitigated by staged imports or upgrading to Workers Paid. | Large-scale public SaaS growth requiring Postgres-specific extensions or multi-million daily writes. |
| **Client Strategy** | Single Web PWA (React 19 + Vite) | Separate Web + Native Android (Jetpack Compose) | One codebase serves desktop, iOS, and Android Chrome (installable, offline IndexedDB + SW), avoiding duplicate UI/testing overhead. | Need for direct Bluetooth/USB dive-computer sync without companion apps. |
| **Charts Strategy** | Custom zero-dependency SVG charts | Chart.js / Recharts / ECharts | Zero bundle bloat, full control over zoomable DM5 dive profile scrubbing (`O(log N)` + 2D closest-segment projection, 1:1 drag pan, `60 fps`), and cohesive nautical visual styling. | Complex interactive BI dashboards requiring multi-series arbitrary datasets. |
| **Offline Strategy** | Cloud D1 source of truth + user-isolated IndexedDB read cache | Local-first CRDT / bidirectional offline writes | Eliminates complex multi-device conflict resolution while guaranteeing full offline consultation on dive boats and strict cache isolation between users. | Requirement to create/edit dives offline and auto-merge later. |
| **Auth & Multi-User** | Google OAuth 2.0 + D1 `users` invite table + 30-day sliding JWT | Public self-signup + password auth, or Auth0/Clerk | Zero password storage, frictionless onboarding for a private FFESSM dive group, instant admin revocation, and seamless 30-day sliding sessions. | Opening public self-registration (would require email verification, rate limiting, and quota controls). |
| **QR Screenshot Parsing** | Client-side `jsqr` (lazy-loaded) + `<canvas>` | Server-side image upload + OCR/QR library | Zero image upload/storage (strict privacy), works across iOS Safari, Android Chrome, and desktop browsers, and adds 0 bytes to initial page load. | Native `BarcodeDetector` universal cross-browser support. |
| **Underwater Photos & Species AI** | Client-side WebP compression (`<canvas>`) + R2 + Gemini 3.5 Flash-Lite REST (`responseSchema`) | Raw multi-MB uploads or Cloudflare Workers AI | Keeps R2 storage ~300 KB/photo (~30k photos in 10 GB free tier), zero backend SDK bloat, high taxonomic accuracy using dive site/depth context, and human-in-the-loop confirmation. | High-volume commercial traffic requiring background queues (Cloudflare Queues) for async batch analysis. |

---

## 6. Testing Strategy

- **Backend (`backend/tests/` — 33 tests across 9 suites):** Schema migrations (`0001`–`0010`), `.fit` binary parser, `.uddf`/`.ssrf`/Shearwater `.xml`/`.sml` parser, DAN `.dl7`/`.zxu` parser, `.zip` archive extractor, FFESSM HTML/PDF parser, Gemini Vision species parser & sightings/species API (with multi-user isolation), ascent-rate & SAC/Nitrox calculators, JWT/Google OAuth/WebAuthn auth, security & `Cache-Control` headers, and API + photo R2 CRUD + non-destructive Suunto sync + full multi-user isolation & admin lifecycle tests.
- **Web PWA (`web/tests/` — 12 tests across 5 suites):** Metric/Imperial conversions, FR/ES translation key parity, calculators & cumulative hours series, `O(log N)` profile geometry + multi-criteria logbook filtering + species catalog search/filtering, and IndexedDB offline cache.

---

## 7. Living Changelog

- **Stage 1–3:** Pre-commit + Gitleaks + custom staging-area security & PII gate, monorepo scaffolding, CI workflows, and living documentation.
- **Stage 4 (`STEP-01`–`STEP-04`):** Cloudflare D1 (`0001_init.sql`), R2 archival, Web Crypto JWT + Google OAuth + WebAuthn Passkeys, zero-dependency Suunto `.fit` binary parser, ascent-rate & SAC metrics, Suunto Cloud API sync, and full REST API.
- **Stage 5–6 (`STEP-05`–`STEP-08`):** React 19 + Tailwind v4 + Vite Web PWA, ES/FR localization, Metric/Imperial converters, IndexedDB offline cache, interactive dive profile chart, Leaflet sites map, Nitrox/SAC calculators, and unified Cloudflare Workers Static Assets deployment.
- **Stage 7 (`STEP-09`–`STEP-12`):** Migration `0002_catalogs_and_paliers.sql`, full CRUD catalogs, stateless draft `.fit` parsing, DM5-style multi-layer `DiveProfileChart`, 2-step quick manual dive creation, unsaved-changes guard, and 3-section `DiveDetailPage`.
- **Stage 8 (`STEP-13`):** Android PWA production readiness — `Cache-Control: no-store, private` on `/api/*`, `registerType: 'prompt'` + `PwaUpdateBanner`, raster/maskable icons, edge-to-edge safe areas, 3-tier adaptive navigation, History API back-gesture sync, `React.lazy` code splitting, `O(log N)` pointer scrubbing, and self-hosted IBM Plex fonts.
- **Stage 9 (`STEP-14`):** FFESSM logbook migrations (`0003`–`0004`), airy logbook cards with multi-criteria filter drawer, merged **Dashboard** with custom SVG charts, view-only fixed **Sites** map, read-only-first **Dive Detail**, auto-numbered dives, unified site workflow, and rebranding to **Journal de plongée / Diario de buceo**.
- **Stage 10 (Profile, FFESSM Sync & Chart Polish):** Migrations `0005`–`0008` (comfort & mood fields, certification PDFs, diver profile, FFESSM `InfoLicencie` read-only sync with automatic `uqr` SVG QR generation and PDF attestation parsing), ascent-ordered deco stop cards with 1-click presets, FFESSM depth buckets (`0–12m`, `12–20m`, `20–30m`, `30–40m`, `40m+`), interactive zoom/pan + 2D closest-segment scrubbing on `DiveProfileChart`, and dedicated `403 Unauthorized` screen.
- **Stage 11 (Multi-Brand Importer & Multi-User Platform):** Zero-dependency `.uddf`/`.xml`/`.sml` parser + 9-brand batch importer in Settings with brand-specific export instructions; migration `0009_multi_user.sql` with `users` table, strict per-user D1/R2/WebAuthn/IndexedDB isolation, Admin User Management UI, client-side QR screenshot license linking (`jsqr`), license & certification PDF replacement, pre-login language switching, French (`fr`) default for new users, and 30-day sliding sessions.
- **Stage 12 (Underwater Photos & AI Marine Species Identification):** Migration `0010_photos_and_species.sql` (`dive_photos`, `species_catalog`, `dive_species_sightings`), per-user R2 photo & thumbnail endpoints, browser-side WebP compression (`imageCompress.ts`), Gemini 3.5 Flash-Lite Vision service (`speciesVision.ts`) with dive site/depth context and structured JSON output, `DivePhotosSection` gallery/lightbox + non-destructive re-analysis (preserving user-confirmed sightings while replacing unconfirmed AI suggestions) with `Analyzed by AI` badge & compact re-run button, and searchable **Species / Espèces** catalog page (`SpeciesPage.tsx`) with sighting KPIs, site breakdowns, and direct dive links.
- **Stage 13 (Multi-Brand Importer Format Expansion & Mobile Nav Polish):** Added zero-dependency `.zip` archive extraction (`zipExtractor.ts`), Subsurface `.ssrf` (plain & gzipped) + Shearwater `.xml` (metric & imperial) parsing in `uddfParser.ts`, and DAN `.dl7`/`.zxu` parser (`dl7Parser.ts`); verified and corrected bilingual `(i)` export instructions across all 9 brands in `SettingsPage.tsx`; streamlined mobile navigation to a single-row 5-slot bottom bar (`Accueil`, `Carnet`, `Sites`, `Espèces`, `Plus`) with a `More` bottom sheet.

---

## 8. GenAI Engineering Governance

This application was built end-to-end with **Generative AI (agentic engineering)** paired with deterministic quality and security controls following [`coding_agent_development_workflow.md`](../coding_agent_development_workflow.md):

- **Human-in-the-Loop Release Control:** All product decisions, architecture approvals, database reconciliations, and Git commits/pushes are explicitly reviewed and executed by the repository owner.
- **Deterministic Verification Loop:** Every change is validated automatically through TypeScript strict checking, ESLint, Ruff, `45` unit/integration tests (`33` backend + `12` web), PWA build verification, SCA (`npm audit`), Gitleaks, and custom staging-area PII/secret inspection.
- **Living Documentation Discipline:** Architecture diagrams, trade-offs, protocol specs, and the stage-by-stage changelog are synchronized with the actual codebase at each milestone and feature branch.

---

## 9. Definition of Done Verification

| Category | Status | Evidence |
| :--- | :---: | :--- |
| **Functionality** | Passed | Multi-user accounts + Admin User Management, strict D1/R2/IndexedDB isolation, `.fit` + `.uddf`/`.ssrf`/Shearwater `.xml`/`.sml`/`.dl7`/`.zxu`/`.zip` 9-brand batch importer with verified export instructions, Suunto Cloud API sync, Google Sign-In (30-day sliding session), unified Dashboard with SVG charts, FFESSM Logbook + multi-filter drawer, read-first Dive Detail with zoomable/pannable DM5 profile chart & underwater photo gallery + AI species identification (Gemini 3.5 Flash-Lite), searchable Species catalog, view-only Sites map, FFESSM read-only Profile with URL/local-QR setup & PDF upload/replace, Equipment catalogs, Nitrox/SAC calculators, FR (default) / ES, Metric / Imperial. |
| **Quality & Testing** | Passed | `33/33` Backend tests + `12/12` Web tests passing; `eslint` and `tsc --noEmit` passing with `0` errors across both packages; PWA production build verified (`dist/sw.js` + `manifest.webmanifest`). |
| **Security & SCA** | Passed | `pre-commit` hooks, `check_staged_security.py --all-tracked` (`115` files passed), Gitleaks scan (`0` leaks), `npm audit --omit=dev --audit-level=high`. |
| **Public-Repo Hygiene** | Passed | Zero local `file:///` paths, zero personal domains/emails/account IDs in tracked docs, `.env.example` sanitized, `local-data/` and `notas/` strictly gitignored. |
