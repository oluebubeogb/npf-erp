# Security notes — NPF ERP Pilot

## Controls implemented

- **Passwords:** Argon2id (Spring Security `Argon2PasswordEncoder`, Bouncy Castle; 19 MiB, 2 iterations). Minimum 12 characters for created accounts. Generic login errors; timing equalised for unknown emails.
- **Two-step login:** TOTP (RFC 6238) required for roles in `TOTP_REQUIRED_ROLES` (default Super Admin, Zone/Command/Area admins, DPO) when `TWO_FACTOR_ENABLED=true` (default). Setting it to `false` allows password-only sign-in for all users and disables setup/recovery-code management; enrolled secrets and recovery codes are preserved. Secrets stored AES-256-GCM encrypted. Super Admin can reset (logged, flagged).
- **Sessions — one device per user:** login with a `deviceId` revokes every other live session (`auth.device_switch` audited, old device pushed `session.revoked`). Access JWT (15 min) carries session + device id; every request checks the session is live and `X-Device-Id` matches. Refresh tokens rotate on every use; presenting an already-used token revokes the session (`auth.refresh_reuse_detected`, flagged). Admin force logout and disable revoke immediately.
- **Web token storage:** refresh token only in an httpOnly, Secure, SameSite=Strict cookie on the dashboard domain (via the Next.js proxy); access token in memory only.
- **Brute force:** account lockout after `LOGIN_MAX_FAILURES` for `LOCKOUT_MINUTES`; per-IP Bucket4j rate limits (global, stricter for login/TOTP and refresh). The client IP is the entry `TRUST_PROXY_HOPS` from the right of `X-Forwarded-For` (2 = Cloudflare + Traefik); never trust more hops than you have.
- **Headers:** Spring Security headers on the API (CSP default-src 'none', frame deny, nosniff, HSTS, no-referrer); frame-deny, nosniff, HSTS, referrer and permissions policies on the dashboard.
- **Authorisation:** role checks plus hierarchy scope on every operational query. Auditor role is read-only. Users can only create/manage strictly junior roles; only Super Admin appoints auditors.
- **Super Admin modes:** Audited mode blocks operational records until a reasoned, timed zone entry; zone admins notified; emergency entry flagged for retrospective review by an Auditor. Mode switches are Super Admin only and audited.
- **Field-level encryption:** next-of-kin contacts and officer last-known location encrypted with AES-256-GCM (`FIELD_ENCRYPTION_KEY`), on top of disk encryption. Decryption only on explicit, reasoned, audited request.
- **Audit trail:** append-only `audit_event` with SHA-256 hash chain (`GET /audit/verify`); triggers block UPDATE/DELETE/TRUNCATE on `audit_event` and `incident_event`. No update/delete route exists in the API.
- **Input validation:** Bean Validation on every request body with unknown JSON fields rejected; Nigerian coordinate bounds check; GeoJSON validated by PostGIS.
- **Containers:** multi-stage builds, non-root user, pinned base images, no host ports published, secrets only via environment.

## Known gaps (pilot)

- A PostgreSQL **superuser** can disable triggers. Production must run the app with a least-privilege role and archive `npf.audit` to object-locked storage (SeaweedFS).
- Field key rotation is not automated (ciphertexts carry a `v1:` version prefix to allow it later). Move the key into OpenBao/HSM.
- No FIDO2/WebAuthn yet (Keycloak target). No MDM device attestation yet.
- Kafka and Redis run without TLS inside the private Docker network; enable TLS/SASL (and Linkerd mTLS) before multi-host deployment.
- Rate limiting is in memory per backend instance (fine for one instance; use Redis-backed Bucket4j when scaling out).
- The escalation worker polls the database (default every 5 s), so an escalation can fire up to that long after it is due. It is safe to run several workers (conditional update).
- Live updates use a native WebSocket authenticated by a first message (`auth`); the access token is not placed in the URL.

## Swapping to Keycloak (production target)

1. Run Keycloak (outside this compose), create realm `npf`, clients `npf-dashboard` (public, PKCE) and `npf-api` (bearer-only). Require OTP/WebAuthn by role.
2. Map roles and scope: put the platform role and the hierarchy node id in token claims (realm roles + a `scope_node` user attribute mapper).
3. In the backend replace the JWT verification in `AuthFilter`/`JwtService` with JWKS verification (Spring Security OAuth2 resource server) of Keycloak tokens (issuer/audience checked), keep the device-session check: on first call per Keycloak session, create/replace the `device_session` for (user, deviceId) so the one-device rule and forced logout still apply (also enable Keycloak's "single session" policy).
4. Remove `/auth/login`, `/auth/totp/*` and `/auth/refresh` from the dashboard; use Keycloak's login with PKCE. Keep audit logging of logins via Keycloak event listener → Kafka `npf.audit`.

## Reporting

Report suspected vulnerabilities privately to the platform security lead. Do not open public issues.
