# Officer app (next phase)

The React Native officer app (Android first) is **not part of this pilot build**. The backend is already mobile-ready:

- **Auth:** `POST /auth/login` with `deviceId` (use a stable hardware-backed ID, e.g. from Android Keystore / MDM). Without the `X-Client: web` header, the refresh token is returned in the JSON body. Store it in Android Keystore / EncryptedSharedPreferences.
- **Every request** sends `Authorization: Bearer <access>` and `X-Device-Id: <deviceId>`. Logging in on another device revokes this one (one device per user).
- **Refresh:** `POST /auth/refresh { refreshToken }` with `X-Device-Id`. Tokens rotate each time; reusing an old one revokes the session.
- **Live updates:** native WebSocket at `wss://<api>/ws`. Within 10 s of connecting send `{"type":"auth","token":"<access>","deviceId":"<deviceId>"}`; the server replies `{"type":"ready"}` or `{"type":"auth_error"}` (then closes). After that it pushes `{"type":"...","data":{...}}` messages (`notification`, `incident.updated`, `incident.escalated`, `platform.mode`, `session.revoked`) and a `ping` every 30 s. Reconnect with backoff; after `auth_error` refresh the token first. `session.revoked` closes the socket: sign the user out.
- **Officer actions:** successful POSTs return HTTP 200 (treat any 2xx as success). `GET /incidents` (own assignments + station), `POST /incidents/{id}/assignments/{aid}/respond`, `POST /incidents/{id}/status` (EN_ROUTE, ON_SCENE, RESOLVED), `POST /incidents` (officer intake), `POST /personnel/me/location` (accepted only while on duty or on an incident; stored encrypted).

Planned scope: offline queue for status updates, FCM push used only as a wake-up (content fetched from the API), Headwind MDM enrolment so only approved police phones can sign in, remote wipe.
