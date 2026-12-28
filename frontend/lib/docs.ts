import type { Role } from './api';

export interface DocSection {
  id: string; title: string; icon: string; summary: string; roles?: Role[];
  blocks: Array<{ heading?: string; text?: string; steps?: string[]; tips?: string[]; link?: { href: string; label: string } }>;
  keywords: string;
}

const ADMINS: Role[] = ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'];

export const DOCS: DocSection[] = [
  {
    id: 'getting-started', title: 'Getting started and signing in', icon: 'overview', summary: 'Sign in with your official email and password.', keywords: 'start login sign in email password first time',
    blocks: [
      { steps: ['Open the sign-in page and enter your official email and password.', 'If your role needs two-step login, enter the 6-digit code from your authenticator app.', 'You land on the Overview. The menu on the left shows only the pages your role can use.'] },
      { tips: ['Forgot your password? Ask your DPO or command admin to reset it.'] },
    ],
  },
  {
    id: 'one-device', title: 'One device per user', icon: 'device', summary: 'Each account can be signed in on one device at a time.', keywords: 'device session signed out elsewhere phone laptop one device',
    blocks: [
      { text: 'Signing in on a new device signs out the previous one straight away. This keeps accounts from being shared.' },
      { text: 'My device shows your current session and recent sessions.', link: { href: '/session', label: 'Open My device' } },
    ],
  },
  {
    id: 'two-step', title: 'Two-step login and recovery codes', icon: 'lock', summary: 'A code from an authenticator app, plus 10 one-time recovery codes.', keywords: '2fa two factor two-step authenticator otp recovery codes backup lost phone',
    blocks: [
      { heading: 'Set up', steps: ['Open Security and choose Set up two-step login.', 'Scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator or similar).', 'Enter the 6-digit code to confirm.', 'Save your 10 recovery codes: copy, download or print them, then tick "I\'ve saved these".'] },
      { heading: 'Lost your phone?', text: 'On the code screen choose "Use a recovery code". Each code works once. When you are running low, create new codes on the Security page; this needs a current authenticator code.' },
      { tips: ['Never share your password or recovery codes. NPF staff will never ask for them.', 'Codes change every 30 seconds. Automatic date and time is best. If your phone\'s clock is a few minutes off, the first code asks for the next one to confirm, and the app then remembers the difference.'], link: { href: '/security', label: 'Open Security' } },
    ],
  },
  {
    id: 'lost-authenticator', title: 'Lost your authenticator', icon: 'key', summary: 'Use a recovery code first. If you have none, a superior resets your two-step login.', keywords: 'lost phone authenticator reset 2fa two-step recovery code new phone locked out',
    blocks: [
      { heading: 'You have a recovery code', steps: ['On the code screen choose "Lost your phone? Use a recovery code".', 'Sign in, then open Security and make new recovery codes.'] },
      { heading: 'You have no recovery code', steps: ['Ask your Super Admin, or a commander above you in your chain, to reset your two-step login.', 'They confirm with their own password and give a reason. This is recorded in the audit log.', 'You are signed out and get a notification. At your next sign-in, scan the new QR code and save your new recovery codes.'] },
      { tips: ['Nobody can reset their own two-step login or a peer\'s. Only a Super Admin can reset another Super Admin.'] },
    ],
  },
  {
    id: 'overview', title: 'Dashboard overview', icon: 'overview', summary: 'Open incidents, P1 alerts, escalations and officers on duty at a glance.', keywords: 'dashboard overview stats cards live map response time',
    blocks: [
      { text: 'The cards show open incidents, open P1 (life at risk) alerts, escalated alerts not yet acknowledged, and officers on duty. Below are the latest open incidents and the live map.' },
      { text: 'Numbers update automatically as alerts come in.' },
    ],
  },
  {
    id: 'alerts', title: 'Alerts: raising, acknowledging, resolving', icon: 'bell', summary: 'From a new alert to acknowledgement and resolution.', keywords: 'alert raise new acknowledge ack resolve close outcome respond',
    blocks: [
      { heading: 'Raise an alert', steps: ['Go to Incidents and choose New alert (or use search).', 'Pick the category and priority. P1 means life at risk.', 'Describe what is happening and set the location on the map or type an address.'] },
      { heading: 'Acknowledge', text: 'When an alert is routed to your station it shows as Awaiting acknowledgement. Open it and choose Acknowledge for station. This stops escalation.' },
      { heading: 'Assign and resolve', steps: ['Assign one or more officers on duty.', 'Officers accept, then move the alert through En route and On scene.', 'Mark Resolved, add an outcome code and Close.'] },
    ],
  },
  {
    id: 'incidents', title: 'Incidents board', icon: 'siren', summary: 'A live board with columns for new, awaiting, responding and resolved.', keywords: 'incidents board kanban columns filter timeline routing suggestions',
    blocks: [
      { text: 'Columns: New (needs routing), Awaiting acknowledgement, Responding and Resolved. Turn on Show closed to see closed incidents.' },
      { heading: 'Routing', text: 'The platform suggests the station whose area covers the location, then the nearest. A dispatcher confirms. Sending it elsewhere needs a reason.' },
      { text: 'Open an incident to see its details, responders and a full timeline.', link: { href: '/incidents', label: 'Open Incidents' } },
    ],
  },
  {
    id: 'escalation', title: 'Escalation in plain words', icon: 'escalation', summary: 'If a station does not acknowledge in time, the next level up is alerted.', keywords: 'escalation timers ladder station division area state zone national overdue',
    blocks: [
      { text: 'Ladder: Station → Division → Area → State → Zone → National.' },
      { steps: ['An alert is routed to a station.', 'If the station has not acknowledged by the timer for a level, that level is notified.', 'As soon as the station acknowledges, escalation stops.'] },
      { text: 'Timers differ by priority: P1 escalates fastest. Authorised admins can change them on the Escalation page.', link: { href: '/escalation', label: 'Open Escalation' } },
    ],
  },
  {
    id: 'map', title: 'Map and tools', icon: 'map', summary: 'CisTech Map with stations, incidents and drawing tools.', keywords: 'map cistech tools draw line text measure area select undo redo fullscreen locate compass',
    blocks: [
      { heading: 'Right-side controls', text: 'Compass, zoom in/out, locate me, home (back to Nigeria) and fullscreen.' },
      { heading: 'Left toolbar', steps: ['Select: click a shape to edit its label, colour or description.', 'Line and Text: draw lines and add labels.', 'Measure: click points to measure distance.', 'Area select: draw an area to list stations and incidents inside it.', 'Undo, redo and expand.'] },
      { tips: ['Keyboard: V select, L line, T text, A area, Ctrl+Z undo, Esc cancel.'] },
    ],
  },
  {
    id: 'stations', title: 'Stations and hierarchy', icon: 'station', summary: 'The station registry and the command structure.', keywords: 'stations hierarchy command division police post area of responsibility aor verify gps',
    blocks: [
      { text: 'Stations lists every division and police post with its GPS status, duty phone and area of responsibility. Command verifies GPS on site.' },
      { text: 'Hierarchy shows Force HQ → Zone → State/FCT Command → Area Command → Division → Post/Unit. You only see your own branch and below.', link: { href: '/hierarchy', label: 'Open Hierarchy' } },
    ],
  },
  {
    id: 'personnel', title: 'Personnel and duty rosters', icon: 'officers', summary: 'Officer records and who is on duty.', keywords: 'personnel officers roster shifts on duty next of kin force number',
    blocks: [
      { text: 'Personnel lists officers by force number, rank and posting. Next-of-kin details are encrypted; viewing them needs a reason and is logged.' },
      { text: 'Duty rosters show who is on duty now and upcoming shifts. Stations with nobody on duty are flagged as not ready.', link: { href: '/rosters', label: 'Open Duty rosters' } },
    ],
  },
  {
    id: 'search', title: 'Search tips', icon: 'search', summary: 'Find anything you are allowed to see with Ctrl/Cmd+K.', keywords: 'search ctrl k command k typo synonyms shortcuts suggestions',
    blocks: [
      { steps: ['Press Ctrl+K (Cmd+K on Mac) or / to open search.', 'Type a name, station, incident reference, category or page.', 'Use ↑ ↓ to move and Enter to open.'] },
      { tips: ['Typos are fine: "garki divison" still finds Garki Division.', 'Try meanings: "pending" shows alerts awaiting acknowledgement.', 'Recent searches appear when the box is empty.'] },
    ],
  },
  {
    id: 'platform-access', title: 'Super Admin: direct vs zone-audited access', icon: 'shield', summary: 'Two ways for the Super Admin to reach zone data.', keywords: 'super admin direct audited mode zone entry reason emergency review', roles: ['SUPER_ADMIN', 'AUDITOR'],
    blocks: [
      { heading: 'Direct', text: 'All zones are open. Every action is logged.' },
      { heading: 'Zone-audited', steps: ['The national view shows counts only.', 'Enter a zone with a reason to open its records for a limited time.', 'Emergency entry lets you add the reason later and is flagged for review.'] },
      { text: 'Zone admins are notified of entries. Auditors can mark entries as reviewed.', link: { href: '/platform', label: 'Open Platform access' } },
    ],
  },
  {
    id: 'partner-integrations', title: 'Super Admin: partner incident integrations', icon: 'shield', summary: 'Register an external platform and let it submit incidents securely.', keywords: 'partner api integrations external platform incidents bearer token scope idempotency rotate credential', roles: ['SUPER_ADMIN'],
    blocks: [
      { heading: 'Create and protect a credential', steps: ['Open Partner integrations and register the platform with a name, unique client code and the command scope where its incidents should appear.', 'Copy the credential when it is shown. It is displayed only once; store it in the other platform’s server-side secret manager, never in browser code or source control.', 'Use Rotate secret if it is lost or exposed. The old secret stops working immediately. Disable an integration to block further submissions without deleting its incident history.'] },
      { heading: 'Endpoint', text: 'Send a POST request to https://<public-NPF-API-host>/integrations/v1/incidents, replacing the host with the public API address for the environment you are connecting to. Send Authorization: Bearer <token> and Content-Type: application/json over HTTPS. The API rate limit applies per source IP; HTTP 429 responses include Retry-After.' },
      { heading: 'Request body', text: 'Required fields: externalIncidentId (stable ID from the sending platform, 1–120 characters), category (SECURITY, CRASH, MEDICAL, FIRE, MISSING_PERSON or OTHER), severity (LOW, MEDIUM, HIGH or CRITICAL), and description (3–2000 characters). For location, send latitude and longitude together, or send address (up to 300 characters). Coordinates must be within the approximate Nigeria bounds accepted by NPF: latitude 4–14 and longitude 2.6–14.8. locationEstimated is optional: true means the coordinates are approximate; false means they are reported as an actual location. Leave it out when sending only an address. Do not send passenger identity, payment, trip manifest or other personal data unless it is necessary to respond to the incident.' },
      { heading: 'Example request', text: 'Replace the API host and token placeholders with the real values. Send a JSON body like this: {"externalIncidentId":"SC-incident-123","category":"SECURITY","severity":"HIGH","description":"Passenger reported a security threat","latitude":9.0765,"longitude":7.3986,"locationEstimated":false}. The sender must make the request from its backend, not browser or mobile app code.' },
      { heading: 'Command scope and station suggestion', text: 'The credential fixes the command scope; the sender cannot set or change it per request. Force Headquarters is the national scope. A narrower command scope limits the station search to eligible stations under that command. When latitude and longitude are supplied, NPF automatically ranks eligible active stations: stations whose area of responsibility contains the point come first, followed by stations ordered by straight-line distance. NPF saves the top result as a station suggestion. A dispatcher still reviews the incident and decides where to route it; NPF does not automatically dispatch officers. If the sender provides only an address, NPF has no coordinates for this automatic station suggestion and a dispatcher must resolve the location.' },
      { heading: 'Priority and duplicate handling', text: 'NPF maps CRITICAL→P1, HIGH→P2, MEDIUM→P3 and LOW→P4. Accepted incidents enter the normal NPF queue as RECEIVED and need police triage. Keep externalIncidentId stable for retries. Repeating it with the same incident data safely returns the original NPF reference with duplicate=true; using it with changed incident data returns HTTP 409. A 201 response means a new incident was accepted; a 200 response means an identical retry had already been accepted. Both return accepted, duplicate, incidentId, reference and status.' },
      { heading: 'Errors and retries', text: 'HTTP 400 means invalid fields or location; HTTP 401 means the credential is invalid/disabled or its assigned command is inactive; HTTP 409 means the externalIncidentId was reused with different incident data; HTTP 429 means rate limited. For 429, wait at least the number of seconds in Retry-After. Retry network failures and 5xx responses with backoff, using the same externalIncidentId and unchanged incident data. Do not create a new externalIncidentId to retry.' },
      { text: 'Review the integration’s activity and status on Partner integrations. Credential lifecycle actions are recorded in the audit log.', link: { href: '/integrations', label: 'Open Partner integrations' } },
    ],
  },
  {
    id: 'audit', title: 'Audit log and verification', icon: 'audit', summary: 'An append-only record of who did what.', keywords: 'audit log verify chain tamper flagged history', roles: ['SUPER_ADMIN', 'AUDITOR', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'],
    blocks: [
      { text: 'Every sign-in, routing, escalation and change is recorded. Entries cannot be edited or deleted.' },
      { text: 'Verify chain checks that no entry was altered. Filter by action or show flagged entries only.', link: { href: '/audit', label: 'Open Audit log' } },
    ],
  },
  {
    id: 'users', title: 'Managing users', icon: 'usercog', summary: 'Create accounts, unlock, sign out devices and reset two-step login.', keywords: 'users accounts create unlock disable reset two-step admin', roles: ADMINS,
    blocks: [
      { text: 'On Users you can add accounts below your level, unlock locked accounts and sign out a user\'s device. A Super Admin, or a commander above the user in their scope, can use Reset 2FA when someone loses their authenticator. It needs your password and a reason, signs the user out and removes their recovery codes. The system-wide TWO_FACTOR_ENABLED environment setting controls whether two-step login is active; when false, users sign in with their password and saved authenticator setups are preserved. TOTP_ALLOWED_DRIFT_STEPS controls normal clock tolerance (1 step = 30 s), and TOTP_MAX_RESYNC_STEPS controls the widest phone clock error the server can learn (10 = about 5 min).', link: { href: '/users', label: 'Open Users' } },
    ],
  },
  {
    id: 'help', title: 'Getting help', icon: 'help', summary: 'Where to go when something does not work.', keywords: 'help support contact problem issue locked out',
    blocks: [
      { steps: ['Account locked? Wait for the lockout to end or ask your admin to unlock it.', 'Lost your authenticator? Sign in with a recovery code, or ask a superior to reset your two-step login (see Lost your authenticator).', 'Wrong data on a station or officer? Tell your DPO or command admin.'] },
      { text: 'For platform problems, contact your command\'s ICT officer with a screenshot and the time it happened.' },
    ],
  },
];

export const visibleDocs = (role: Role) => DOCS.filter((d) => !d.roles || d.roles.includes(role));
