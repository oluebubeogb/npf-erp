# NPF Station Emergency Response Platform — Pilot v0.0.7 (Spring Boot)

A pilot of the Nigeria Police Force station registry and emergency-response workflow: a verified register of stations and personnel, duty rosters, and one accountable flow from alert → dispatcher-confirmed routing → station acknowledgement → assignment → responder acceptance → closure, with configurable escalation and an append-only audit trail.

Full requirements: [`docs/NPF_Platform_Overview.md`](docs/NPF_Platform_Overview.md). Status: **pilot for stakeholder review**. The seeded hierarchy and pilot accounts (real-sounding Nigerian names, `@beuden.com.ng` emails) are placeholders until confirmed by NPF.

## What is in the pilot

| Area | Pilot behaviour |
|---|---|
| Hierarchy | Force HQ › Zone › State/FCT Command › Area Command › Division › Post/Unit, plus special formations. Access is scoped to the user's branch. |
| Stations | GPS point + optional area-of-responsibility (AOR) polygon in PostGIS. Command verifies GPS; moving a station voids verification. |
| Routing | Suggests the station whose AOR contains the point, then nearest by distance, with confidence, reasons and on-duty count. **A dispatcher confirms**; overrides need a reason. |
| Incidents | Received → Triage → Awaiting ack → Acknowledged → Assigned → En route → On scene → Resolved → Closed, plus Duplicate / Cancelled / False report / Unable to respond (reason required). P1/P2 closure needs DPO or command. Reopen keeps history. |
| Escalation | Timers per priority and level stored in the DB (Escalation page). A separate worker service (same image) polls routed, unacknowledged alerts every few seconds, escalates them up the chain and notifies that level. Timers are derived from the routing time, so they survive restarts. |
| Rosters | Shifts per station/unit, overlap checks, live "on duty now", "not dispatch-ready" warning. |
| Personnel | Force number as natural key; next-of-kin encrypted (AES-256-GCM); viewing needs a reason and is audited. Officer location accepted only on duty/on incident, encrypted. |
| Auth | Argon2id passwords (Spring Security + Bouncy Castle), JWT access (15 min) + rotating refresh tokens, **one device per user**, refresh-reuse detection, TOTP two-step login for admins/DPO, lockout, Bucket4j rate limits, security headers. |
| Super Admin | **Direct** mode (all zones, logged) or **Audited** mode (anonymised national counts; "enter zone" with reason → timed session with banner, zone admins notified; emergency entry flagged for review). Enforced in the API. |
| Audit | Append-only, hash-chained table; DB triggers block UPDATE/DELETE/TRUNCATE; chain verification endpoint. |
| Events | Alerts, escalations and audit events published to Kafka (`npf.alerts`, `npf.escalations`, `npf.audit`). If Kafka is down the platform continues. |
| Live UI | A native WebSocket (`/ws`) pushes updates to dashboards; falls back to polling. |
| Branding | Official NPF crest (`frontend/public/brand/npf-logo.png`) in the sidebar, login, 2-step login, favicon and app icons. |
| Interface | Premium design system: fixed navy sidebar (grouped, does not scroll with the page), sticky topbar with icon buttons and hover labels, soft icon tiles (grey inactive, blue on amber when active), sleek cards with 20–24 px gaps, mobile bottom nav + drawer, tables become cards on phones. Respects reduced motion. |
| Smart search | Ctrl/Cmd+K (or `/`) search across pages, actions, incidents, stations, commands, officers, users and audit, via `GET /search/suggest`. Scope-checked by role and command; pg_trgm typo tolerance; synonym/intent map (crime categories, "unacknowledged", Nigerian place aliases); recent searches and keyboard navigation. |
| 2-step login | Guided setup (scan QR → enter code → save recovery codes). **10 single-use recovery codes**, Argon2-hashed, shown with copy/download/print and an "I've saved these" confirmation. Usable at login. New codes need an authenticator code; an admin reset removes them. All logged. |
| CisTech Map | MapLibre map with right-side round controls (compass, zoom, locate, home, fullscreen) and a left toolbar (select, line, text, measure, area select, undo, redo, expand). Attribution "CisTech Map \| OpenFreeMap © OpenMapTiles Data from OpenStreetMap", editable by the Super Admin on Platform. |
| Escalation page | Plain-language ladder Station → Division → Area → State → Zone → National with human timers ("after 3 min"). |

## v0.0.10 changes

- `TOTP_MAX_RESYNC_STEPS` default lowered from 30 (about 15 min) to 10 (about 5 min). Phones whose clock is up to about 5 minutes off can still be learned with two consecutive codes. The cap stays at 120 (about 1 hour); set the variable higher in Coolify if needed. Existing saved offsets are kept.

## v0.0.9 changes (phone clock tolerance)

- **Phones with a manually set clock now work.** The server learns each user's clock offset (RFC 6238 section 6 resynchronisation) instead of requiring automatic time.
  - Codes are checked around the user's saved offset, plus or minus `TOTP_ALLOWED_DRIFT_STEPS`. Small drift is tracked automatically on each sign-in.
  - If a code does not fit but matches a time up to `TOTP_MAX_RESYNC_STEPS` away (default 10 steps, about 5 min), the app says "Your phone's clock is about N min off. Enter the next code to confirm." A second, later code at the same offset saves it. One code alone never signs in or enrols.
  - Works for sign-in setup, Security page setup and sign-in. A user whose clock changes later is re-learned the same way. Wrong codes still count toward lockout; the wide search can only propose an offset, so guessing is no easier.
  - Replay protection tracks the last used absolute step. Admin 2FA reset and "Start over" set the offset back to 0. Audit: `auth.totp_offset_learned` and `auth.totp_offset_adjusted` (with minutes).
- Migration `V5` adds four columns to `app_user` (offset default 0, pending candidate); existing users are unaffected. New setting: `TOTP_MAX_RESYNC_STEPS`.

## v0.0.8 changes (2-step login fix and admin reset)

- **Authenticator "wrong code" fix.** The code check was correct (verified against the RFC 6238 test vectors); the faults were around it:
  - Setup made a **new secret every time** the QR was requested (each sign-in, reload or retry), so a QR already added to Google or Microsoft Authenticator silently stopped matching. The pending secret is now **reused until setup is confirmed**, with a "Start over with a new code" option.
  - The code box cut a pasted `123 456` (the apps show and copy the space) to 5 digits, and the server only accepted exactly six digits. Spaces and dashes are now accepted and stripped.
  - Wrong codes on the Security page returned 401, which the app read as "session ended". They now return a normal error.
  - The error now says "Check your phone's date & time is set to automatic", and when the code matches a time the server does not accept it says how many minutes the phone clock is ahead or behind (also recorded in the audit log as `auth.totp_clock_skew`).
- **Clock tolerance** is `TOTP_ALLOWED_DRIFT_STEPS` (default 1 = +/-30 s). The otpauth link states SHA1, 6 digits, 30 s and URL-encodes issuer and email. The manual key is shown in groups of four and is copyable.
- **Replay protection:** a code works once. A different code from the next 30 s step is always accepted, and a reset or new secret clears the replay marker, so valid codes are not rejected.
- **Admin 2-step reset (lost authenticator):** `POST /users/{id}/2fa/reset` with `reason` and the actor's own `password` (or a current 2-step `code`). Allowed for a Super Admin, or a Zone, Command, Area, DPO or Unit Head account whose role is strictly above the user's and whose scope covers them. Never yourself, a peer, or a Super Admin (unless you are one). It clears the secret and recovery codes, signs the user out everywhere, forces setup at next sign-in (even for roles that do not require 2-step), writes an audit entry (`user.totp_reset`) and notifies the user. Users shows 2-step as On, Off or Reset pending. This replaces the old Super Admin only `/users/{id}/reset-totp`.
- Migration `V4` adds three nullable columns to `app_user` (no data is changed). New setting: `TOTP_ALLOWED_DRIFT_STEPS`. The help page has a new "Lost your authenticator" entry.

## v0.0.7 changes (memory and scale)

- **Lower idle memory, same behaviour.** Backend and worker JVMs now size their heap from the container limit (backend about 384 MB, worker about 192 MB), cap metaspace, code cache, direct memory and thread stacks, and return unused heap while idle. Backend uses G1 with string de-duplication; the worker uses the serial collector, C1 only and lazy bean creation. Both exit on out-of-memory so Docker restarts them cleanly.
- **Headless worker.** `NPF_ROLE=worker` no longer starts Tomcat, the WebSocket stack, controllers or the security filter chain. It still runs the escalation poller. Its health check reads a heartbeat file (`/tmp/npf-worker-alive`) that the poller touches after every successful poll.
- **Right-sized pools.** Hikari 10 (worker 4) with idle trimming; Tomcat connection cap and accept queue; response compression; smaller Hibernate plan cache and Kafka producer buffer. Virtual threads stay on.
- **Bounded in-memory state.** Rate-limit buckets are swept when idle (and capped); WebSocket sockets are capped per instance.
- **Kafka, Postgres, Redis tuned.** Kafka heap 128 to 256 MB, 7-day retention, 64 MB segments, fewer threads. Postgres `shared_buffers`, `max_connections`, `work_mem` set and JIT off. Redis `maxmemory` 128 MB with `noeviction` (Redis only carries live-update pub/sub; sessions and tokens are in Postgres).
- **Memory limits on every service**, all adjustable with env vars. See "Scaling for production" below and the "Memory & scaling" section of `.env.example`.

## Scaling for production

Every memory, heap, pool and limit setting is an env var with a pilot-sized default; set them in Coolify (Environment Variables). `.env.example` lists each one with the pilot value next to a suggested prod value for several thousand users.

1. **Raise the container limits first** (`BACKEND_MEM_LIMIT`, `POSTGRES_MEM_LIMIT`, `KAFKA_MEM_LIMIT`, and so on). The backend and worker heaps follow the limit (60% and 50%), so no JVM flags need touching. Pass your own `BACKEND_JAVA_OPTS` / `WORKER_JAVA_OPTS` only for custom tuning.
2. **Keep the database connections in balance:** `PG_MAX_CONNECTIONS` must be above (backend replicas x `DB_POOL_SIZE`) + `WORKER_DB_POOL_SIZE` + about 10. Past about 200 connections, put PgBouncer in front of Postgres rather than raising it further. Raise `PG_SHARED_BUFFERS` to about 25% of the Postgres limit.
3. **Concurrent users** are bounded by the DB pool and `TOMCAT_MAX_CONNECTIONS` (requests run on virtual threads, so `TOMCAT_THREADS_MAX` only matters if you turn those off with `SPRING_THREADS_VIRTUAL_ENABLED=false`). Open live sockets are capped per instance by `WS_MAX_CONNECTIONS`; each costs a few KB idle.
4. **Run more than one backend** when one instance saturates (add replicas behind the proxy; live updates already fan out through Redis, sessions are in Postgres). One worker is enough; several are safe because escalation is a conditional update.
5. **Kafka** is a single broker that only receives events. Raise `KAFKA_HEAP_OPTS` and `KAFKA_MEM_LIMIT` together; use retention (`KAFKA_LOG_RETENTION_HOURS`) and the disk size to control storage. Three brokers belong with the scale-out step in the hardening checklist.
6. **Watch** the memory graph in Coolify after each change; if a container sits near its limit under load, raise that limit and its heap, not just one of them.

## v0.0.6 changes

- CisTech map: the feature properties panel (line, label/text, area) and the area-select result panel now open beside the left vertical tool rail. The panel's left edge is about 9 px to the right of the rail and its top is aligned with the rail's top, including when the rail is collapsed. The panel stays inside the map and scrolls internally if it is tall. It slides in subtly from the rail (respecting reduced motion). On phones (under 640 px) it opens as a bottom sheet.

## v0.0.5 changes

- Clean cards: removed the thick navy left-border accent on P1 incident cards. P1 is shown by the P1 chip only. Thin grey timeline and tree connector lines are unchanged.
- Every count drills down: overview stat cards, response times, stations/verified/closed counts, zone cards, incident status-group counts, hierarchy node counts, officer and station counts, roster "On duty now", audit entries and flagged entries, alert badges and map legend counts are links to the records behind them. Target pages read the URL filters (e.g. `/incidents?status=open&priority=P1`, `/personnel?status=on_duty`, `/stations?verified=true`, `/audit?flagged=true`, `/notifications?unread=1`, `/hierarchy?under=<id>`) and show removable filter chips. Numbers have hover and keyboard-focus states. Response-time figures open the incidents that make up the average. In audited mode the national zone cards link to zone entry, because records cannot be opened before entering a zone.
- Backend: `GET /incidents` accepts `priority` (comma list), `category`, `station`, `scope` (org node id), `escalated=true`, `acked=true` and `status=open` or a comma list of statuses, all within the caller's scope. The list limit is raised from 300 to 1000.
- Searchable pickers: one reusable `Combobox` replaces every native `<select>`. It filters as you type with typo-tolerant matching (the search fuzzy helper and synonyms), supports keyboard navigation, highlights matches, and has grouping, a clear button, an empty state and a capped list height. Large sets use the new scope-checked `GET /search/lookup?type=station|node|officer|user&q&limit` with debounce. Incident category accepts a custom value. On phones it opens as a bottom sheet. Short fixed lists (P1–P4, station type, hierarchy type, roster role) are segmented buttons.
- Incidents page: the card board is replaced by sleek rows. Columns: priority, reference, category and location, status, escalation level, station/unit, assigned officer, age. The column header is sticky, rows are paged 50 at a time, and a whole row opens the detail drawer by click or keyboard (↑ ↓ Enter). The old board columns are segmented tabs with drill-down counts, with sort options (newest, oldest, priority, most escalated). Phones show compact two-line rows. All URL filters are kept.
- Assign officers (incident detail): the scrolling checkbox list is replaced by a multi-select type-ahead combobox. It searches officers on the server (name, rank, force number, unit), lists on-duty and same-station officers first and then the nearest, shows avatar initials and chips, shows selected officers as removable chips above the field, and enables Assign once at least one officer is chosen.
- Login page: "Nigeria Police Force" has more space under the logo (16 px on desktop, 14 px on phones) and is optically centred under it.

## v0.0.4 changes

- Pilot seed (`SEED_PILOT_DATA=true`) also creates 22 incidents with timelines, assignments and in-app alerts across the FCT and Lagos stations, spread over the past 14 days. Created once (platform setting `pilotIncidentsSeeded`). Open unacknowledged alerts are recent, so the escalation worker does not fire a burst on boot.
- New `/docs` User guide: sticky contents on desktop, collapsible sections on mobile, role-aware sections, indexed in global search.
- Login page: "Nigeria Police Force" now sits directly under the logo as one brand lockup.

## v0.0.3 changes

- `V3__remove_leftover_pilot_seed_rows.sql`: cleans rows left by the earlier pilot seed in databases upgraded in place (accounts on the `.example` domain, `DEMO-` force numbers, "(sample)" labels). Deletes them where nothing depends on them; otherwise disables and renames them. Append-only audit and incident timeline are untouched. No effect on a clean database.
- Security page: the "My device" and "Never share codes" cards are compact rows; icons have a default 18 px size so no icon can render oversized.
- Type scale about 6–7% smaller sitewide. Form inputs stay 16 px on phones so iOS does not zoom.

## v0.0.2 changes

- CisTech Map replaces Leaflet everywhere maps appear; AOR can be drawn on the map.
- Sitewide premium design system, new logo, mobile layout.
- Global smart search with scope-checked backend endpoint (`V2` migration adds pg_trgm and trigram indexes).
- 2-step login page and 10 single-use recovery codes (`V2` migration adds `recovery_code`).
- Escalation page rewritten in plain language.
- Seed rewritten for the pilot: NPF structure (Zone 7 FCT/Niger/Kaduna, Zone 2 Lagos/Ogun), Nigerian names, `@beuden.com.ng` emails; passwords from env.


## Architecture

```
Browser ──HTTPS──> frontend (Next.js 14, :3000) ──/api proxy──> backend (Spring Boot 3, Java 21, :4000) ──> PostgreSQL 16 + PostGIS
   └────── WebSocket (/ws) ───────────────────────────────────────────────┘        │  ├─> Redis (live-update pub/sub)
                                                                                   │  └─> Kafka (KRaft, events)
                                                     worker (same image, NPF_ROLE=worker) <┘
```

- `backend/` — Spring Boot 3.4 / Java 21 / Maven (wrapper included, dependencies pinned). Spring Security (JWT, Argon2), JPA + Hibernate Spatial + PostGIS, Flyway (`src/main/resources/db/migration`, additive only), Spring Kafka, Redis, Bucket4j. The same image runs the API (`NPF_ROLE=api`, default; also seeds and migrates) and the escalation worker (`NPF_ROLE=worker`).
- `frontend/` — Next.js 14 App Router + Tailwind (brand palette only; **no red**) + configurable maps: MapLibre GL/OpenFreeMap by default, or Google Maps JavaScript API when `MAP_PROVIDER=google` and `GOOGLE_MAPS_API_KEY` are set. The Google renderer supports station/incident markers, map picking, focus and area boundaries. A server-side proxy (`app/api/[...path]`) keeps the refresh token in an httpOnly cookie on the dashboard's own domain and forwards `X-Forwarded-For` unchanged.
- `scripts/smoke-test.js` — end-to-end test (Node 18+, no packages). Needs `SEED_PILOT_DATA=true` with `SEED_USER_PASSWORD`; pilot/staging only.
- `mobile/` — officer app is next phase (see its README). APIs already accept `X-Device-Id`.
- `docker-compose.yml` — postgres, redis, kafka, backend, worker, frontend. Health checks use Spring Actuator.

## Run locally (Docker)

```bash
cp .env.example .env      # fill in the required values
docker compose up -d --build
```

To use Google Maps, enable the Maps JavaScript API in a Google Cloud project, set `MAP_PROVIDER=google` and `GOOGLE_MAPS_API_KEY` in `.env` / Coolify, and restrict that key to the Maps JavaScript API and the dashboard's HTTP referrers. The key is delivered to browsers by the runtime config endpoint, so it must be a referrer-restricted browser key; it is not a server secret. If the provider is set to Google without a key, the app falls back to MapLibre. Google Maps billing and usage limits are managed in Google Cloud.

For local HTTP set `COOKIE_SECURE=false`, `CORS_ORIGINS=http://localhost:3000`, `PUBLIC_API_URL=http://localhost:4000` and create `docker-compose.override.yml` publishing ports 3000 and 4000.

Without Docker: Postgres with PostGIS + Redis, then `cd backend && ./mvnw -DskipTests package`, export the variables from `.env.example` (plus `JDBC_DATABASE_URL=jdbc:postgresql://localhost:5432/npf`, `DB_USER`, `POSTGRES_PASSWORD`, `REDIS_URL`), run `java -jar target/npf-erp.jar` and, for escalation, `NPF_ROLE=worker PORT=4001 FLYWAY_ENABLED=false java -jar target/npf-erp.jar`. Frontend: `cd frontend && npm ci && npm run build && npm start` with `BACKEND_INTERNAL_URL=http://localhost:4000`. Tests: `API_URL=http://localhost:4000 SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SEED_USER_PASSWORD=... node scripts/smoke-test.js`.

## Deploy on Coolify (Docker Compose build pack)

Dev URLs used as defaults: dashboard `https://npf.beuden.com.ng`, API `https://api.npf.beuden.com.ng`.

1. Push this repo to a new private GitHub repo.
2. Coolify › your project › **+ New Resource** › **Private Repository (GitHub App)** (or Deploy key) › pick the repo and branch.
3. **Build Pack: Docker Compose**, compose file `/docker-compose.yml`.
4. **Environment Variables** — set the *Required* values from `.env.example`: `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_ACCESS_SECRET`, `FIELD_ENCRYPTION_KEY`, `SUPER_ADMIN_EMAIL` (one or more comma-separated addresses), `SUPER_ADMIN_NAME` (matching comma-separated names in the same order), and `SUPER_ADMIN_PASSWORD` (shared initial password for newly created Super Admins). For example, `SUPER_ADMIN_EMAIL=admin1@example.gov.ng,admin2@example.gov.ng` and `SUPER_ADMIN_NAME=Jane Doe,John Smith`. The email and name lists must have the same number of entries. Existing accounts are left untouched; missing configured accounts are created with the shared initial password. Each admin should change that password after first sign-in. Generate secrets with `openssl rand -hex 32` (and `openssl rand -base64 32` for `FIELD_ENCRYPTION_KEY`). For the pilot set `SEED_PILOT_DATA=true` and `SEED_USER_PASSWORD` (min 12 chars) once, then set `SEED_PILOT_DATA=false`. Defaults already match the dev URLs (`CORS_ORIGINS`, `PUBLIC_API_URL`, `TRUST_PROXY_HOPS=1`).
5. **Domains**: on the `frontend` service `https://npf.beuden.com.ng:3000`; on the `backend` service `https://api.npf.beuden.com.ng:4000` (the `:port` is the container port Coolify routes to). No domains for postgres, redis, kafka or worker.
6. **DNS (HostAfrica)**: create A records for `npf` and `api.npf` on `beuden.com.ng` pointing at the VPS IP. Coolify (Traefik) issues the Let's Encrypt certificates. `TRUST_PROXY_HOPS=1` (Traefik only); set 2 only if you later put Cloudflare's orange-cloud proxy in front.
7. **Deploy**. The backend runs Flyway migrations and the idempotent seed, then starts (first start takes about 30–60 s; health checks allow for it). Watch the backend logs for `Super Admin created`. The worker starts after the backend is healthy.
8. Open the dashboard, sign in as the Super Admin and enrol two-step login with an authenticator app. The platform starts in **Audited** mode.
9. Optional (pilot/staging only, needs pilot accounts): run `scripts/smoke-test.js` from any machine with Node 18+ against the API URL.

**Operational rules**
- **Never run `docker compose down -v`** or delete the `npf_pgdata` volume: it destroys the database. Use `docker compose down` / Coolify restart.
- Back up `FIELD_ENCRYPTION_KEY` offline. Without it, encrypted fields cannot be recovered.
- Migrations (Flyway) are additive only. Never edit an applied `V*.sql`; add a new migration (e.g. `V3__...sql`).
- Back up Postgres daily (`pg_dump` or pgBackRest) and test restores.

## Production hardening checklist (outside this pilot compose)

- [ ] **Disk encryption:** LUKS on all servers (set at OS install).
- [ ] **VPN:** WireGuard at host level; restrict the dashboard and SSH to the VPN.
- [ ] **Database:** Percona Distribution for PostgreSQL with `pg_tde`, pgAudit, Patroni failover, pgBackRest encrypted backups; separate least-privilege app role (no superuser, so audit triggers cannot be disabled).
- [ ] **Secrets/keys:** OpenBao (Vault) for secrets and the field-encryption key; SoftHSM then a real HSM before national rollout.
- [ ] **Identity:** Keycloak (OIDC) as the identity provider, FIDO2 keys for senior officers (see SECURITY.md for the swap).
- [ ] **Object storage:** SeaweedFS with object lock for write-once audit archive and attachments; ship `npf.audit` from Kafka there.
- [ ] **Monitoring:** Wazuh (SIEM), Prometheus, Grafana and Loki.
- [ ] **Edge:** Nginx + ModSecurity WAF + CrowdSec in front of Coolify/Traefik.
- [ ] **Devices:** Headwind MDM, approved police phones only.
- [ ] **Maps:** self-hosted OpenStreetMap tile server (`MAP_TILE_URL`).
- [ ] **Scale-out:** K3s across two Nigerian sites; Linkerd mTLS between services; Kafka with 3 brokers.
- [ ] Independent penetration test and NDPA audit before go-live.

## Brand colours

Deep navy `#13174B` (primary), royal blue `#0E0E80`, green `#008042` (success/resolved/on duty), yellow `#FEFE0B` with `#020617` text (urgent/pending), soft blue `#7E91FF` (secondary), white. P1 = yellow on navy. No red anywhere: the Tailwind palette is replaced, so red classes do not exist.

---
NPF Station Emergency Response Platform — Pilot
