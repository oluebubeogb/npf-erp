# NPF Station Emergency Response Platform — Pilot v0.0.4 (Spring Boot)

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
- `frontend/` — Next.js 14 App Router + Tailwind (brand palette only; **no red**) + the **CisTech Map** (MapLibre GL, OpenFreeMap tiles) with drawing, measurement and area-select tools. A server-side proxy (`app/api/[...path]`) keeps the refresh token in an httpOnly cookie on the dashboard's own domain and forwards `X-Forwarded-For` unchanged.
- `scripts/smoke-test.js` — end-to-end test (Node 18+, no packages). Needs `SEED_PILOT_DATA=true` with `SEED_USER_PASSWORD`; pilot/staging only.
- `mobile/` — officer app is next phase (see its README). APIs already accept `X-Device-Id`.
- `docker-compose.yml` — postgres, redis, kafka, backend, worker, frontend. Health checks use Spring Actuator.

## Run locally (Docker)

```bash
cp .env.example .env      # fill in the required values
docker compose up -d --build
```

For local HTTP set `COOKIE_SECURE=false`, `CORS_ORIGINS=http://localhost:3000`, `PUBLIC_API_URL=http://localhost:4000` and create `docker-compose.override.yml` publishing ports 3000 and 4000.

Without Docker: Postgres with PostGIS + Redis, then `cd backend && ./mvnw -DskipTests package`, export the variables from `.env.example` (plus `JDBC_DATABASE_URL=jdbc:postgresql://localhost:5432/npf`, `DB_USER`, `POSTGRES_PASSWORD`, `REDIS_URL`), run `java -jar target/npf-erp.jar` and, for escalation, `NPF_ROLE=worker PORT=4001 FLYWAY_ENABLED=false java -jar target/npf-erp.jar`. Frontend: `cd frontend && npm ci && npm run build && npm start` with `BACKEND_INTERNAL_URL=http://localhost:4000`. Tests: `API_URL=http://localhost:4000 SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SEED_USER_PASSWORD=... node scripts/smoke-test.js`.

## Deploy on Coolify (Docker Compose build pack)

Dev URLs used as defaults: dashboard `https://npf.beuden.com.ng`, API `https://api.npf.beuden.com.ng`.

1. Push this repo to a new private GitHub repo.
2. Coolify › your project › **+ New Resource** › **Private Repository (GitHub App)** (or Deploy key) › pick the repo and branch.
3. **Build Pack: Docker Compose**, compose file `/docker-compose.yml`.
4. **Environment Variables** — set the *Required* values from `.env.example`: `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_ACCESS_SECRET`, `FIELD_ENCRYPTION_KEY`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`. Generate with `openssl rand -hex 32` (and `openssl rand -base64 32` for `FIELD_ENCRYPTION_KEY`). For the pilot set `SEED_PILOT_DATA=true` and `SEED_USER_PASSWORD` (min 12 chars) once, then set `SEED_PILOT_DATA=false`. Defaults already match the dev URLs (`CORS_ORIGINS`, `PUBLIC_API_URL`, `TRUST_PROXY_HOPS=1`).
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
