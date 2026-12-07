# NPF Station Emergency Response Platform

**Working name:** NPF Station Emergency Response Platform  
**Document type:** Platform overview — purpose, flows, roles, architecture and rollout  
**Status:** Proposed requirements for stakeholder review, not an approved Nigeria Police Force (NPF) policy  
**Date:** 7 December 2026  
**Audience:** NPF leadership, command operations, Divisional Police Officers (DPOs), unit heads, ICT, implementation partners and developers

This overview merges two draft specifications. The longer development specification is the baseline for caution: an internal-first pilot, dispatcher-confirmed routing, configurable escalation timers, special formations, and compliance with the Nigeria Data Protection Act 2023 (NDPA). The shorter system brief supplies useful structure (modules, dashboards, training and KPI language) after removing over-promises and unsafe wording.

Nothing here confirms access to government systems, station counts, official command labels, service targets or integration permissions. Those must be validated with NPF during discovery. No real personnel records or station coordinates are included.

---

## 1. Purpose and scope

The platform gives NPF one verified register of stations, units and personnel, and one accountable workflow from an incident alert to acknowledgement, dispatch, escalation and closure.

When an alert is received, the system recommends the responsible station and available resources. A dispatcher confirms routing. The duty desk and authorised leaders are notified. Acknowledgement, assignment, responder acceptance, mobilisation, arrival and closure are recorded separately. Command dashboards show readiness and response performance only within approved scope. Local commands remain responsible for operational decisions in their jurisdictions.

The platform must distinguish:

- a notification being *delivered* from a station *acknowledging* or an officer *accepting* a task
- a station being *geographically closest* from that station being *responsible and able* to respond

It must work with uneven Nigerian connectivity through offline preparation, reliable synchronisation, and documented telephone and radio fallbacks.

### In scope (first operational release / pilot)

- Configurable organisational hierarchy, including special formations
- Station geotagging, jurisdiction records and independent verification
- DPO and unit-head accounts, personnel onboarding against an authorised posting or identity reference
- Emergency contacts (public, operational and welfare kept strictly separate) and duty rosters
- Internal incident intake (dispatcher, officer, authenticated partner API)
- Map-based routing *recommendations*, human confirmation, dispatch, configurable escalation, status tracking
- Command-scoped dashboards, audit trails and essential reporting
- Web console for administrators, DPOs and dispatchers; Android-first officer app with offline queue
- Super Admin dual-mode access and a one-device-per-user login rule

### Later, separately approved workstreams

- Public reporting channels (citizen app, USSD, SMS shortcode)
- 112 / emergency communications centre integration
- Computer-Aided Dispatch, vehicle or resource tracking, richer offline maps
- Inter-agency assistance (for example FRSC, NEMA, Fire Service, NSCDC) and an iOS application
- NIMC identity verification and direct NPF personnel-database integration

### Out of scope

- Facial recognition, covert tracking, interception, predictive profiling, or any autonomous use-of-force system
- Replacing criminal case management after an incident is handed to investigations
- Payroll or human-resource systems
- A guarantee of emergency-service arrival times
- Assumed direct access to telecom subscriber location, government personnel databases, or the national 112 network

The platform does not claim to operate the national 112 service.

---

## 2. Command hierarchy

Access follows the NPF chain of command: each level sees and manages only what sits beneath it, unless a Super Admin enters a zone under the audited-access rules in section 6.5. Labels, reporting lines and the number of zones are **to be confirmed by NPF** against the approved Force structure. FCT Command should be styled as FCT Command, not as a “State Command.”

The DPO is the onboarding hub for a division. Levels above verify and oversee. Police posts and outposts are *child stations* with their own commanders, not units of the parent division.

```mermaid
flowchart TD
  FHQ["Force Headquarters<br/>IGP · national policy and oversight"]
  ZONE["Zonal Command<br/>AIG · coordination and cross-state support"]
  STATE["State Command or FCT Command<br/>Commissioner of Police · verification and control room"]
  AREA["Area Command<br/>Area Commander · supervision and mutual aid"]
  DIV["Division / main station<br/>DPO · accountable station leadership"]
  POST["Police posts and outposts<br/>Post commanders · child stations"]
  UNIT["Units at the station<br/>Unit heads · rosters and team readiness"]
  OFF["Officers on duty<br/>All ranks, by approved roster"]
  SF["Special formations<br/>Parallel authorised hierarchy"]

  FHQ --> ZONE
  ZONE --> STATE
  STATE --> AREA
  AREA --> DIV
  DIV --> POST
  DIV --> UNIT
  UNIT --> OFF
  POST --> OFF
  FHQ -.-> SF
```

**Special formations** (examples, **to be confirmed by NPF**) may include Police Mobile Force, Force CID, intelligence and counter-terrorism or IRT-type units, Ports, Airports, Railways, Highways, and training colleges. They use an authorised parallel hierarchy and must not be forced into ordinary divisional boundaries. They can receive or assist incidents only under approved procedures, with one owning station or formation retained.

A change of leadership, a station rename, a relocation or a boundary change must preserve historical incident links. Every station receives an immutable internal identifier and a separately managed official station code.

---

## 3. Roles and rank-to-role matrix

Rights come from the *position*, not the person. A transfer moves the account; it never creates a second account. Delegation is time-limited, revocable and logged. Emergency access requires a reason, an expiry and retrospective review.

| Role | Principal responsibilities | Important restrictions |
|---|---|---|
| Super Admin (Force ICT / national platform authority) | Configure hierarchy, integrations and the platform access mode; appoint command administrators; oversee national readiness | Mode 2 does not grant silent nationwide operational access. Switching modes is Super Admin only and is logged. Administration does not by itself mean unrestricted incident access |
| IGP / Force HQ command | National dashboard; issue directives; final escalation | Sees national data according to approved policy |
| Zonal admin (AIG office) | Oversee the zone; approve authorised cross-state support | Cannot alter another command’s records without delegated authority |
| State / FCT admin (CP office) | Create Area Commands and divisions; verify GPS tags and DPO appointments; run the control room | Cannot self-approve their own command appointment |
| Area Commander | Supervise divisions; reassign or reinforce escalated incidents | Cannot silently change incident ownership |
| DPO | Activate the station; set area of responsibility; appoint unit heads; approve personnel and rosters | Cannot self-approve their own DPO appointment |
| Unit head / post commander | Onboard personnel in scope; set rosters; confirm contacts | Cannot create a DPO or move officers outside delegated scope |
| Control-room operator / duty dispatcher | Intake, triage, confirm routing, dispatch, monitor | Cannot grant administrative privileges |
| Officer / responder | Receive, accept or decline, update status; maintain own operational contacts | Cannot browse nationwide directories |
| Auditor / Data Protection Lead | Review approved logs and compliance records | Read-only; sensitive fields masked unless separately authorised. This role is *not* the Divisional Police Officer |
| Citizen / reporting partner | Submit alerts and view approved updates *when that channel is enabled* | No access to private personnel contacts or operational maps |

### Rank-to-role mapping (to be validated by NPF)

The following is **general NPF knowledge, not confirmed in the source specifications**. Official ranks, typical post holders and any exceptions must be signed off before build.

| Typical rank (to confirm) | Typical platform role (to confirm) |
|---|---|
| Inspector-General of Police (IGP) | Force HQ command |
| Deputy Inspector-General (DIG) | Force HQ departmental oversight; proposed chair of the programme steering committee |
| Assistant Inspector-General (AIG) | Zonal Command admin |
| Commissioner of Police (CP) | State Command or FCT Command admin |
| Deputy Commissioner (DCP) | Senior command / area or departmental roles as posted |
| Assistant Commissioner (ACP) | Area Commander |
| Chief Superintendent / Superintendent (CSP / SP) | Often DPO of a division |
| Deputy / Assistant Superintendent (DSP / ASP) | Unit head, post commander, or duty supervisor, as posted |
| Inspector | Post commander or unit supervisor, as posted |
| Sergeant, Corporal, Constable | Officers / responders on the duty roster |

---

## 4. Modules at a glance

1. **Station registry and GPS tagging** — unique station codes, on-site capture, jurisdiction polygons, verification before dispatch eligibility.
2. **Station onboarding** — command creates the division; DPO activates with MFA; go-live only when the readiness checklist is complete.
3. **Personnel onboarding** — invitations and bulk upload against an authorised posting or service identifier, not a phone number alone.
4. **Emergency contacts** — public duty numbers, restricted operational contacts, and next-of-kin welfare contacts as three separate classes.
5. **Duty rosters and readiness** — shifts, gaps, handover, and a “not dispatch-ready” state when no valid duty recipient exists.
6. **Incident intake, routing, dispatch and escalation** — human confirmation of routing; delivery, acknowledgement and acceptance are distinct events.
7. **Dashboards and reports** — scoped by command; percentiles, not only averages.
8. **Platform administration** — Super Admin modes, device sessions, audit, and integrations.

---

## 5. Key flows

### 5.1 Station onboarding and GPS tagging

A command administrator creates or imports a provisional station. A designated field verifier captures the station entrance or approved reference point on site. The application records latitude, longitude, reported accuracy, time and capture method (WGS84; store latitude and longitude as distinct fields). A command reviewer approves the record or returns it. The station receives no alerts until it is verified and the readiness checklist is complete: GPS tag, jurisdiction / area of responsibility, duty-desk line, leadership, at least one unit, and a valid duty roster.

A station *point* is not a jurisdiction. Approved boundary polygons, effective dates, overlaps, mutual-aid relationships and fallback responsibilities are stored separately. Where boundaries are not yet verified, the system recommends stations for dispatcher confirmation rather than presenting a definitive jurisdiction.

```mermaid
flowchart TD
  A[Command admin creates provisional station] --> B[Field verifier captures GPS on site]
  B --> C[System checks Nigeria bounds, format and duplicates]
  C --> D{Accuracy and identity acceptable?}
  D -->|No| E[Returned for correction]
  E --> B
  D -->|Yes| F[Command reviewer verifies location and jurisdiction]
  F --> G{Approved?}
  G -->|No| E
  G -->|Yes| H[DPO appointment verified separately]
  H --> I[Units, contacts and duty roster completed]
  I --> J[Dispatch-ready station]
```

Manual map-pin edits require a reason and secondary approval. Location changes are versioned. Historical incidents keep the routing context used at the time.

### 5.2 Personnel onboarding via posting reference

A telephone number alone is not proof of appointment. DPO appointment starts from an authorised posting reference (Force posting order or equivalent — **process to be confirmed with NPF and, where relevant, the Police Service Commission**). A separate reviewer approves the appointment. The DPO receives a time-limited invitation on a verified channel, activates the account, sets up multifactor authentication, and accepts acceptable-use terms.

The DPO creates approved units and nominates unit heads. Unit heads may onboard personnel only within their assigned units. Officers are invited or uploaded from an approved template, matched to the authorised personnel source where access exists, otherwise verified manually and documented. The officer confirms contact ownership. Operational access is granted only when the person is active, appropriately assigned, and on duty.

Transfers, leave, suspension, retirement and separation update both permissions and dispatch eligibility. The previous officer’s identity record is not deleted when a posting changes. Invitations cannot set privileged roles from untrusted spreadsheet fields.

```mermaid
flowchart TD
  A[Authorised posting reference received] --> B[Command nominates DPO against a verified station]
  B --> C[Independent reviewer approves appointment]
  C --> D[DPO activates account with MFA]
  D --> E[DPO creates units and nominates unit heads]
  E --> F[Unit head or DPO invites officers by service identifier]
  F --> G[Officer verifies contacts and completes profile]
  G --> H[Reviewer activates operational access]
  H --> I[Officer placed on an approved duty roster]
  I --> J[Dispatch-eligible only while active and on duty]
```

### 5.3 Duty roster and readiness

Unit heads propose rosters; the DPO or a delegated supervisor approves them. Rosters record start and end times, unit, duty supervisor, team members, handover and availability. Timestamps are stored in UTC and displayed in Africa/Lagos (WAT). Overlaps and gaps are flagged; overrides need a reason.

Availability includes available, assigned, temporarily unavailable, off duty and suspended. Being online is not the same as being available for dispatch. Shift changes preserve active incident ownership until an explicit handover is accepted. Contacts are re-confirmed at activation, after a number change, and at a configurable interval (a proposed starting interval is 90 days). Duty supervisors confirm readiness at shift start. A station with no valid duty recipient appears as not dispatch-ready.

Next-of-kin records are never selected as dispatch recipients.

### 5.4 Alert intake, routing, dispatch, escalation and closure

**Pilot intake** is internal: dispatcher entry, officer entry, and authenticated partner API. Public app, USSD, SMS and 112 integration are later workstreams that need separate authority, interfaces and tests.

A trained dispatcher confirms location, immediate danger, category and possible duplicates. The system must not fabricate GPS coordinates or assume the reporter’s device location is the incident location. When coordinates are missing, the dispatcher resolves a landmark or address and records that the point is estimated.

Routing logic:

1. Validate the location and its uncertainty.
2. Find the approved responsible jurisdiction, if available.
3. Check the station’s activation status, duty recipients, relevant unit capability and resource availability.
4. Recommend that station and suitable on-duty units. If no boundary match exists, recommend verified candidates by proximity and available travel-time data.
5. If the responsible station lacks resources, retain an accountable owner and request approved mutual aid — do not silently transfer responsibility.
6. Present confidence, routing reasons and exceptions. Record human acceptance or override before operational assignment.

Distance is a fallback, not proof of the fastest route.

The duty desk receives the alert first under approved policy, with DPO and unit-head visibility as required. Delivery receipts, station acknowledgement and responder acceptance are separate events. A push notification is not an accepted assignment.

Core states: Received, Under Triage, Routed, Awaiting Acknowledgement, Acknowledged, Assigned, En Route, On Scene, Resolved, Closed. Alternate outcomes (Duplicate, Cancelled, False Report, Unable to Respond) need a reason. Closure requires an outcome code and a reviewer according to severity. Reopening preserves history. Changes after closure are appended corrections, not silent overwrites.

```mermaid
flowchart TD
  A[Alert received<br/>dispatcher, officer or approved API] --> B[Validate and triage<br/>location, priority, duplicates]
  B --> C[System recommends station<br/>jurisdiction first, then proximity]
  C --> D{Dispatcher confirms routing?}
  D -->|Override with reason| E[Assign authorised owner]
  D -->|Confirm| E
  E --> F[Notify duty desk and on-duty units]
  F --> G{Station acknowledges in time?}
  G -->|No| H[Escalate by configured rules]
  H --> F
  G -->|Yes| I[Assign team]
  I --> J{Responder accepts?}
  J -->|No| K[Reassign or escalate]
  K --> I
  J -->|Yes| L[En route → On scene]
  L --> M[Resolved → reviewed closure]
```

**Escalation** is a set of configurable operating rules, not a guaranteed arrival time and not a nationwide “response in 60 seconds” promise. Timers, clock start, repeat rules and priority definitions must be agreed with NPF. Documented *design assumptions* for a Critical alert in a pilot — not approved police standards — have included 60 seconds to station acknowledgement, an initial escalation at 60 seconds, and command-level escalation by 180 seconds. Final values are signed off per command if needed.

Typical escalation path (destinations and timers configurable):

| Trigger | Required action |
|---|---|
| Primary notification fails | Try the approved backup channel; show the failure on the duty desk |
| No station acknowledgement by the deadline | Notify the alternate duty recipient and the DPO or acting DPO |
| Continued non-acknowledgement | Escalate to the Area / command operations desk and recommend an authorised backup station |
| Station acknowledges but no team accepts | Escalate to the DPO or unit supervisor for reassignment or reinforcement |
| Responder unreachable or misses an agreed update | Create a supervisor welfare or status-check task; do not infer harm automatically |
| Cross-boundary or specialist assistance needed | Request authorised command coordination; keep one incident owner |
| Platform outage | Activate telephone / radio continuity and reconcile events after restoration |

If resources are short, the incident keeps one owner while authorised reinforcement is requested.

### 5.5 Super Admin access modes

Super Admin has a platform-wide toggle between two modes. Only Super Admin can switch modes. Every switch is logged. The current mode is always visible in the interface.

**Mode 1 — Direct Access**

- One dashboard covering all zones
- Full Super Admin rights
- Every action is logged

**Mode 2 — Zone-by-Zone Audited Access**

- The national view is an anonymised overview only (no unrestricted drill-down into operational records)
- To work in a zone, Super Admin enters that zone with a recorded reason
- The session is timed (for example two hours) and shows a persistent banner naming the zone and remaining time
- The audit trail of entry, actions and exit is immutable
- The zone’s command administrator is notified
- Emergency entry that records the reason afterwards is allowed, and is flagged for retrospective review

```mermaid
flowchart TD
  A[Super Admin signs in] --> B{Current platform mode}
  B -->|Mode 1 Direct Access| C[Full national dashboard<br/>all actions logged]
  B -->|Mode 2 Zone-by-Zone| D[Anonymised national overview]
  D --> E[Request entry to a named zone<br/>with reason]
  E --> F[Timed session with visible banner<br/>zone command admin notified]
  F --> G[Work in that zone only]
  G --> H{Session ends or is closed?}
  H --> I[Immutable audit retained]
  E --> J[Emergency entry<br/>reason recorded afterwards]
  J --> K[Flagged for review] --> F
  L[Switch mode — Super Admin only] --> M[Switch is logged<br/>new mode shown everywhere]
  M --> B
```

### 5.6 Device login and the one-device rule

A user may have only one active session at a time.

- Logging in on a new device immediately revokes the previous session
- Each session is bound to a device identifier
- Refresh tokens rotate on every use, so a stolen token stops working after the next legitimate refresh
- The user can see their currently active device
- An administrator can force a logout
- Every login, device switch, revocation and forced logout is logged
- Headwind MDM ensures only approved police-issued phones can use the officer app; a lost device can be wiped

```mermaid
flowchart TD
  A[User authenticates via Keycloak<br/>MFA; FIDO2 for senior officers] --> B{Device approved by MDM?}
  B -->|No| C[Access denied and logged]
  B -->|Yes| D{Existing session on another device?}
  D -->|Yes| E[Revoke old session<br/>notify user and log the switch]
  D -->|No| F[Bind session to this device]
  E --> F
  F --> G[Issue rotating refresh token]
  G --> H[User sees active device]
  I[Admin force-logout] --> J[Session revoked and logged]
```

---

## 6. Data model (summary)

This is a selected logical model, not a complete physical schema. Assignment records connect incidents to responders. Device-captured, client-event and server-received timestamps are stored separately where applicable.

| Entity | Key data | Rules |
|---|---|---|
| Organisation | Identifier, type, name, parent, active dates | Hierarchy cannot loop; history is preserved; special formations allowed |
| Station | Official code, type (division, post, outpost or formation site), coordinates, verification, status | Belongs to an approved organisation; location is versioned |
| Jurisdiction / AOR | Polygon, effective dates, exceptions | Separate from the station GPS point |
| Person / Officer | Service identifier (for example Force number), rank, status | Force number is the natural key; identity numbers masked in ordinary lists |
| RoleAssignment | Account, role, organisation scope, validity, approver | Enforces station and unit boundaries and acting appointments |
| Unit | Station, name, capability, head assignment | Head is a role assignment, not a hard-coded name |
| ContactPoint | Owner, type, channel, value, verification, visibility | Public, operational and welfare contacts are distinct classes |
| DutyRoster / Shift | Unit, supervisor, time window, approval | Overlaps and gaps validated; handover recorded |
| Incident | Source, location, priority, owner, state | Stable identity; one accountable owner |
| Assignment | Incident, team or person, acceptance, status | Several assisting teams allowed |
| IncidentEvent | Action, actor, timestamps, reason | Append-only |
| NotificationAttempt | Recipient, channel, result, retry | Delivery is not acknowledgement |
| EscalationRule / Event | Priority, timer, destination, execution | Rules are versioned and auditable |
| DeviceSession | User, device identifier, issued and revoked times | One active session per user |
| Attachment | Storage reference, scan status, access class | Restricted signed access and retention policy |
| AuditEvent | Actor, action, target, scope, time, reason | Written to locked object storage; cannot be silently altered |

Sensitive fields — at minimum next-of-kin details and officer live locations — are encrypted at field level in addition to disk encryption. Officers’ live locations are visible only to the approved chain of command and the control room, and only while on duty or on an incident. There is no default off-duty tracking.

---

## 7. Architecture and recommended stack

All components are open source and hosted in Nigeria. Application traffic stays on Nigerian servers. Firebase Cloud Messaging is used only as a wake signal; the officer app then fetches alert content from NPF-controlled servers, so message bodies do not pass through Google.

```mermaid
flowchart TB
  subgraph clients [Clients]
    WEB[Next.js dashboards<br/>VPN only]
    APP[React Native officer app<br/>Android first, MDM enrolled]
  end

  subgraph edge [Edge]
    WG[WireGuard VPN]
    NGX[Nginx gateway<br/>ModSecurity · CrowdSec]
  end

  subgraph apps [Application services — NestJS modules]
    GW[API gateway and identity broker]
    ST[Stations and organisation]
    PE[Personnel and rosters]
    IN[Incidents, routing and dispatch]
    ES[Escalation timers]
    AU[Audit service]
  end

  subgraph data [Data and events]
    PG[(Percona PostgreSQL<br/>PostGIS · pg_tde · pgAudit)]
    KF[Apache Kafka]
    RD[Redis]
    SW[SeaweedFS<br/>object lock for audit]
  end

  subgraph id [Identity and keys]
    KC[Keycloak]
    OB[OpenBao + SoftHSM]
  end

  WEB --> WG --> NGX
  APP --> NGX
  NGX --> GW
  GW --> KC
  GW --> ST
  GW --> PE
  GW --> IN
  IN --> ES
  ST --> PG
  PE --> PG
  IN --> PG
  IN --> KF
  ES --> KF
  AU --> KF
  AU --> SW
  IN --> RD
  GW --> OB
```

### Applications

- **Backend:** NestJS (TypeScript), modular services for stations, personnel, alerts, escalation and audit
- **Web dashboards:** Next.js with Tailwind, served only through the gateway and, for command consoles, WireGuard VPN
- **Officer app:** React Native, Android first, with an encrypted offline queue for weak coverage; radio or SMS fallback remains documented
- **Push:** Firebase Cloud Messaging as a wake signal only
- **Maps:** self-hosted OpenStreetMap tiles with Leaflet, so station and officer locations are not sent to a commercial map provider

### Data

- **Database:** Percona Distribution for PostgreSQL, with PostGIS, pg_tde (file encryption), pgAudit, Patroni (failover) and pgBackRest (encrypted backups)
- **Field-level encryption:** pgcrypto and/or application encryption for next-of-kin data and officer locations
- **Events:** Apache Kafka carries every alert, escalation and audit event as a durable, replayable record
- **Cache and timers:** Redis (escalation schedules and short-lived presence)
- **Object storage:** SeaweedFS on Nigerian VPS servers, with object lock so audit logs are write-once. No Cloudflare R2 or other foreign object store

### Security tooling

- **Identity:** Keycloak — MFA for operational users; hardware security keys (FIDO2) for senior officers; role and command-scope enforcement
- **Keys:** OpenBao (open-source Vault) with SoftHSM for the pilot; a hardware security module (HSM) before national rollout. An HSM is a tamper-resistant device that holds master keys and performs cryptographic operations so keys never leave the device
- **Device management:** Headwind MDM — only approved police phones; remote wipe
- **Gateway:** Nginx with ModSecurity and CrowdSec
- **Remote access:** WireGuard VPN for dashboards
- **Service mesh:** Linkerd is reserved for the national Kubernetes rollout, not the Coolify pilot
- **Monitoring:** Wazuh (security monitoring); Prometheus, Grafana and Loki (uptime, logs, alert-processing performance)

### Deployment

- **Pilot:** Docker Compose on Coolify. Each first-party app (backend, dashboards) has its own Dockerfile; Compose brings up the whole stack. Railpack and static build packs are not used.
- **Outside Coolify, on the host:** WireGuard, LUKS disk encryption (set at server install), and Headwind MDM (best on its own server).
- **National rollout:** K3s (lightweight Kubernetes) across two Nigerian sites — for example Galaxy Backbone and a commercial Tier-grade site such as Rack Centre or MainOne — with encrypted replication between them.

---

## 8. Security and NDPA

The platform holds officers’ personal and next-of-kin data and, when authorised, live locations. It should be treated as a high-risk system under the NDPA from day one. This document is not legal advice. A data-protection impact assessment, legal review, and formal appointment of a **Data Protection Lead** (not abbreviated in a way that clashes with Divisional Police Officer) are required before a live pilot.

Controls:

- MFA for staff; FIDO2 keys for senior officers; device binding; session expiry and idle timeouts to be agreed
- TLS on every connection; disk encryption (LUKS plus pg_tde); field-level encryption for the most sensitive attributes; keys in OpenBao, never in source code
- Server-enforced organisation scope on APIs, object storage, maps, exports and subscriptions — not only filters in the user interface
- No default off-duty location tracking; location sharing only for an approved operational purpose
- Public pages and lock-screen notifications expose minimum information; SMS must not carry sensitive incident narratives by default
- Privacy notice for any later public channel, in languages agreed with NPF (the earlier brief proposed English, Hausa, Yoruba, Igbo and Pidgin)
- Personal data hosted in Nigeria
- Personal-data breaches reported to the Nigeria Data Protection Commission within the statutory period (72 hours under the NDPA, subject to legal confirmation)
- Independent penetration test and NDPA review before go-live, and on a recurring schedule thereafter
- Officer briefing on location policy through official welfare and command channels (not a trade-union process)

---

## 9. Audit

Every security-sensitive and operationally significant event is recorded: logins, device switches and forced logouts, Super Admin mode changes and zone entries, role changes, station approvals, contact edits, incident access, dispatch, transfers, exports and emergency access.

- Application audit events are append-only in the database and also shipped to SeaweedFS with object lock (write-once, retention enforced)
- Kafka retains a replayable log of alerts, escalations and audit messages
- pgAudit records database queries
- Wazuh watches for anomalous access patterns
- Super Admin cannot silently erase or rewrite locked audit objects
- Retention periods (incidents, location pings, media, audit) are to be confirmed with NPF Legal. An earlier draft proposed seven years for incidents and audit, and 90 days for location pings; those figures are not approved policy

---

## 10. Integrations

All integrations require approval, contracts or memoranda of understanding, and test environments. Partner credentials cannot enrol privileged personnel or read private contacts unless explicitly authorised.

| System | Purpose | When |
|---|---|---|
| SMS / USSD / voice via a licensed Nigerian aggregator; shortcodes from the NCC | Officer fallback alerts; later, public shortcodes if approved | Pilot may use SMS as officer fallback only; public USSD/SMS is a later workstream |
| 112 emergency centres | Hand calls into the platform as incidents and share status back | Later; not assumed for the first pilot unless NPF and the 112 operator authorise it |
| NPF personnel records | Pre-fill name, rank and posting by Force number | Later; format and access to be confirmed |
| NIMC | Verify an officer’s National Identification Number once at onboarding | Later |
| Self-hosted maps and routing | Base maps, optional travel-time estimates, landmark geocoding | Pilot |
| Partner agencies (FRSC, NEMA or SEMAs, Fire Service, NSCDC, and others if approved) | Refer and receive incidents outside police scope | Later |

Existing NPF emergency or complaint channels should be reviewed with Force ICT before any overlap is designed.

---

## 11. Suggested measurements and KPIs

Software latency and operational response times must be reported separately. Arrival time cannot be inferred from a notification target. Where an arrival event was never recorded, report it as missing — do not treat it as a zero response time. Avoid ranking stations without considering geography, case mix, staffing and data completeness.

Useful operational intervals (from explicit recorded events): intake to triage; intake to station acknowledgement; assignment to responder acceptance; acceptance to mobilisation; mobilisation to arrival; unresolved alerts; notification failures; escalation rate; contact freshness. Display median and 90th/95th percentiles, not only averages.

An earlier draft suggested pilot targets such as all pilot stations GPS-verified and live, a high share of officers onboarded with verified contacts, and a low share of Critical alerts reaching the highest escalation level. Those numbers are planning ideas only and must be replaced by targets NPF signs off after discovery. Citizen satisfaction ratings, if used at all, need explicit NPF approval before they appear in a first release.

Proposed *engineering* baselines (also to be validated): core platform availability, ordinary-read latency, time from accepted intake to queued notification, and recovery objectives. An earlier specification used 99.9% monthly availability, a 95th percentile of five seconds from accepted intake to queued notification, a recovery-point objective of five minutes and a recovery-time objective of 60 minutes, as design assumptions — not contractual commitments.

---

## 12. Phased rollout

Two earlier drafts proposed different calendars: a **32-week** path from discovery to handover, and a **24-month** path to all territorial commands (pilot in the FCT and two State Commands, then further waves). Both are estimates, not committed delivery dates. National coverage depends on a signed-off station inventory, procurement, connectivity, training and command approvals. **Pilot commands are still an open decision.**

A practical sequence:

1. **Discovery and governance** — validate hierarchy, operating procedures, data inventory, privacy review, Super Admin policy, product owner, and pilot scope.
2. **Foundation** — identity and scoping, station registry, geotagging, personnel roles, CI/CD, approved Nigerian hosting, Docker Compose stack on Coolify.
3. **Operational MVP** — contacts, rosters, internal intake, dispatcher-confirmed routing, dispatch, Kafka-backed notification and escalation, core dashboards, one-device login.
4. **Hardening** — security testing, offline sync, load tests, disaster-recovery and key-restoration drills, object-lock verification on audit files.
5. **Controlled live pilot** — representative urban, rural and low-connectivity stations; internal users only unless a public channel is separately approved.
6. **Wave-based expansion** — command-led onboarding, verified inventory, training, monitored activation; later, K3s across two Nigerian sites.
7. **Stabilisation and handover** — support runbooks, ownership, remaining rollout plan, and any approved public or 112 workstreams.

No station goes live until its location, leadership, roster, emergency channels, fallback procedure and training are verified. Each wave needs command sign-off and a rollback / continuity plan. Legacy spreadsheets are imported into a staging area first.

Training should be role-specific and must cover acknowledgement versus delivery, escalation, contact confidentiality, approximate locations, handover, resource shortages and outage fallback.

---

## 13. Principal risks

| Risk | Mitigation |
|---|---|
| Incorrect coordinates or obsolete station records | Field verification, independent approval, version history, periodic review |
| Outdated duty contacts | Shift-start checks, re-confirmation reminders, tested backup channels |
| Unauthorised personnel enrolment | Posting or service-identifier checks, expiring invitations, scoped approval |
| Alert fatigue | Priority rules, duty-specific recipients, duplicate review, escalation discipline |
| Jurisdiction disputes | Approved boundaries, visible routing reasons, human override, command coordination |
| Network or power interruptions | Offline queue, durable Kafka and outbox, exercised telephone / radio fallback, power continuity for duty-desk devices |
| Sensitive information disclosure | Minimum-data design, field encryption, restricted contacts, lock-screen limits, export auditing |
| False confidence from automation | Explicit acknowledgement and acceptance states; dispatcher confirms routing |
| Officer concern about location tracking | Track only on duty or on incident; clear signed policy; official welfare and command briefing |
| Frequent posting of DPOs | In-app handover from a posting reference; command can reassign |
| Insufficient field resources | Readiness visibility; keep one owner; authorised reinforcement |
| Lost encryption keys | Key backup and practised restore before go-live |
| Foreign or unapproved hosting | Nigerian VPS and data centres only; no foreign object store for police data |
| Rollout delay from bad inventories | Staged cleansing and activation gates, not an assumed nationwide go-live |

---

## 14. Open decisions for NPF

1. Sponsoring authority, product owner, procurement route, and legal / data-controller responsibilities.
2. Official command hierarchy labels, number of zones, special-formation structures, and the rank-to-role matrix.
3. Authorised station inventory and the personnel identity-validation process (including whether the NPF personnel database and Police Service Commission posting data can be used, and in what form).
4. Public versus restricted contact categories, and the contact re-confirmation interval.
5. Incident priorities, routing ownership rules, acknowledgement timers, escalation and mutual-aid procedures — all configurable, all to be signed off.
6. Whether the first release is internal only (recommended) and whether any 112, SMS/USSD public channel, or partner integration is authorised for the pilot.
7. Whether citizen response-rating appears at all, and in which release.
8. Hosting sites, data residency, retention, device-management policy, and Super Admin mode-2 session length (two hours is a starting proposal).
9. Pilot commands (an earlier draft suggested the FCT plus two State Commands; the commands themselves are not chosen).
10. Training owners, acceptance signatories, and who funds officer devices, data bundles and MDM after the programme ends.
11. Validated performance and load targets, and post-launch support arrangements.

---

## 15. What still costs money

The recommended stack itself has no licence fees. Remaining costs — **no figures are estimated here** — are:

- Servers and Nigerian data-centre space (pilot VPS; later two sites)
- SMS, USSD and voice usage, and any NCC shortcodes
- Hardware security keys for senior officers
- Police-issued phones and Headwind MDM operations
- A real HSM before national rollout
- Independent penetration testing and an NDPA audit
- Staff time for GPS survey, AOR digitisation, training and a 24/7 service desk

---

## 16. Guiding recommendation

Start with a verified station-and-personnel registry linked to duty readiness and accountable, dispatcher-confirmed dispatch. Demonstrate the full incident-to-response workflow in a controlled internal pilot. Then activate further commands through signed-off waves. A populated map or a contact directory is not, by itself, a functioning emergency-response service.

## Brand colours

Taken from the official NPF website. No red is used anywhere on the platform.

| Colour | Hex | Use |
|---|---|---|
| Deep navy | `#13174B` | Primary: navigation, headings, main buttons |
| Royal blue | `#0E0E80` | Headers, highlights, active states |
| Green | `#008042` | Success, resolved, on-duty |
| Yellow | `#FEFE0B` | Urgent and pending alerts (with dark text) |
| Near-black | `#020617` | Body text, text on yellow |
| Soft blue | `#7E91FF` | Secondary buttons and links |
| White | `#FFFFFF` | Backgrounds |

Emergency (P1) alerts use yellow on deep navy for maximum contrast.
