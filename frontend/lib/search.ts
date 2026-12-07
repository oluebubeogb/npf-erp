/**
 * Smart search: typo-tolerant fuzzy matching, a synonym/intent map (police words, Nigerian place names) and recent searches.
 * The server does the record search (scope-checked, pg_trgm); this file expands the query and ranks pages and actions.
 */
import type { Role } from './api';
import { visibleDocs } from './docs';
import { visibleNav } from './nav';

export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();

/** Damerau-Levenshtein distance (optimal string alignment). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
const wordSim = (a: string, b: string) => { const l = Math.max(a.length, b.length); return l ? 1 - editDistance(a, b) / l : 0; };
const grams = (s: string) => { const p = `  ${s} `; const g = new Set<string>(); for (let i = 0; i < p.length - 2; i++) g.add(p.slice(i, i + 3)); return g; };
function trigram(a: string, b: string) { const A = grams(a), B = grams(b); let n = 0; A.forEach((g) => { if (B.has(g)) n++; }); return n / (A.size + B.size - n || 1); }

/** 0..1 — how well `query` matches `text` (prefix > substring > per-word typo match > trigram). */
export function fuzzy(query: string, text: string): number {
  const q = norm(query), t = norm(text);
  if (!q || !t) return 0;
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.96;
  if (t.split(' ').some((w) => w.startsWith(q))) return 0.92;
  if (t.includes(q)) return 0.85;
  const qw = q.split(' '), tw = t.split(' ');
  let sum = 0;
  for (const w of qw) {
    let best = 0;
    for (const x of tw) {
      const pre = x.startsWith(w) ? 0.95 : 0;
      const sim = w.length >= 3 ? wordSim(w, x.slice(0, Math.max(w.length, Math.min(x.length, w.length + 1)))) : 0;
      best = Math.max(best, pre, sim, w.length >= 4 ? wordSim(w, x) : 0);
    }
    sum += best;
  }
  return Math.max((sum / qw.length) * 0.9, trigram(q, t) * 0.85);
}

interface Concept { words: string[]; terms?: string[]; intents?: string[]; pages?: string[]; label?: string }
/** Meaning map: what people type → what to look for. */
const CONCEPTS: Concept[] = [
  { words: ['robbery', 'robber', 'robbers', 'rob', 'armed', 'gunmen', 'gun', 'one chance', 'stickup'], terms: ['armed robbery'], intents: ['cat:Armed robbery'], label: 'Armed robbery alerts' },
  { words: ['kidnap', 'kidnapping', 'kidnapped', 'abduct', 'abduction', 'ransom'], terms: ['kidnapping'], intents: ['cat:Kidnapping'], label: 'Kidnapping alerts' },
  { words: ['burglary', 'burglar', 'break in', 'breakin', 'housebreaking', 'theft', 'stolen', 'thief'], terms: ['burglary'], intents: ['cat:Burglary'], label: 'Burglary alerts' },
  { words: ['assault', 'fight', 'attack', 'beaten', 'stabbing'], terms: ['assault'], intents: ['cat:Assault'], label: 'Assault alerts' },
  { words: ['domestic', 'domestic violence', 'wife', 'husband', 'family'], terms: ['domestic violence'], intents: ['cat:Domestic violence'], label: 'Domestic violence alerts' },
  { words: ['riot', 'protest', 'crowd', 'disturbance', 'unrest', 'mob'], terms: ['public disturbance'], intents: ['cat:Public disturbance'], label: 'Public disturbance alerts' },
  { words: ['accident', 'crash', 'rta', 'collision', 'traffic', 'road'], terms: ['road traffic incident'], intents: ['cat:Road traffic incident'], label: 'Road traffic incidents' },
  { words: ['missing', 'missing person', 'lost child', 'lost'], terms: ['missing person'], intents: ['cat:Missing person'], label: 'Missing person alerts' },
  { words: ['fire', 'burning', 'inferno', 'blaze'], terms: ['fire'], intents: ['cat:Fire (assist)'], label: 'Fire assist alerts' },
  { words: ['pending', 'unattended', 'unacknowledged', 'unacked', 'no ack', 'waiting', 'awaiting', 'not acknowledged', 'ignored', 'unanswered'], intents: ['unacked'], pages: ['/incidents'], label: 'Alerts awaiting acknowledgement' },
  { words: ['escalated', 'escalation', 'escalate', 'overdue', 'late', 'delayed'], intents: ['escalated'], pages: ['/escalation', '/incidents'], label: 'Escalated alerts' },
  { words: ['urgent', 'critical', 'emergency', 'life', 'p1', 'priority 1'], intents: ['p1', 'open'], label: 'Open P1 alerts' },
  { words: ['open', 'active', 'ongoing', 'current'], intents: ['open'], pages: ['/incidents'], label: 'Open incidents' },
  { words: ['closed', 'resolved', 'done', 'finished'], intents: ['closed'], label: 'Closed incidents' },
  { words: ['unrouted', 'triage', 'new alert', 'unassigned'], intents: ['unrouted'], label: 'Alerts not yet routed' },
  { words: ['cop', 'cops', 'officer', 'officers', 'policeman', 'policemen', 'policewoman', 'personnel', 'staff', 'men', 'constable', 'sergeant', 'inspector', 'corporal'], pages: ['/personnel', '/rosters'] },
  { words: ['police post', 'post', 'outpost', 'station', 'stations', 'division', 'divisions', 'precinct', 'police station', 'dpo'], terms: ['division', 'police post'], pages: ['/stations'] },
  { words: ['settings', '2fa', 'two factor', 'two-step', 'two step', 'authenticator', 'otp', 'security', 'password', 'recovery', 'backup codes', 'mfa'], pages: ['/security'] },
  { words: ['device', 'session', 'sessions', 'logout', 'sign out', 'signed in'], pages: ['/session'] },
  { words: ['audit', 'log', 'logs', 'trail', 'tamper', 'chain'], pages: ['/audit'] },
  { words: ['roster', 'rosters', 'shift', 'shifts', 'on duty', 'duty'], pages: ['/rosters'] },
  { words: ['map', 'gis', 'gps', 'location', 'locations'], pages: ['/map'] },
  { words: ['zone', 'zones', 'command', 'commands', 'hierarchy', 'structure', 'formation', 'area command'], pages: ['/hierarchy'] },
  { words: ['user', 'users', 'account', 'accounts', 'login', 'logins', 'locked'], pages: ['/users'] },
  { words: ['mode', 'access', 'direct', 'audited', 'enter zone', 'zone entry', 'attribution'], pages: ['/platform'] },
  { words: ['alerts', 'notifications', 'notification', 'bell', 'inbox'], pages: ['/notifications'] },
  { words: ['dashboard', 'home', 'overview', 'summary'], pages: ['/'] },
  { words: ['docs', 'documentation', 'help', 'guide', 'manual', 'how to', 'faq', 'support', 'tutorial'], pages: ['/docs'] },
  // Nigerian place names and nicknames
  { words: ['abj', 'abuja', 'fct', 'federal capital'], terms: ['abuja', 'fct'] },
  { words: ['eko', 'lasgidi', 'lagos', 'gidi'], terms: ['lagos'] },
  { words: ['island', 'lagos island', 'obalende', 'idumota'], terms: ['lagos island', 'lion building', 'ebute ero'] },
  { words: ['vi', 'victoria island'], terms: ['victoria island'] },
  { words: ['area f', 'ikeja', 'alausa', 'allen'], terms: ['ikeja', 'alausa'] },
  { words: ['area 1', 'area 11', 'garki'], terms: ['garki', 'area 11'] },
  { words: ['wuse', 'wuse 2', 'zone 5', 'wuse market'], terms: ['wuse'] },
  { words: ['ph', 'port harcourt', 'rivers'], terms: ['port harcourt', 'rivers'] },
  { words: ['kd', 'kaduna'], terms: ['kaduna'] },
  { words: ['minna', 'niger'], terms: ['niger', 'minna'] },
  { words: ['abeokuta', 'ogun'], terms: ['ogun', 'abeokuta'] },
  { words: ['onikan', 'zone 2'], terms: ['zone 2', 'onikan'] },
  { words: ['zone 7'], terms: ['zone 7'] },
  { words: ['fhq', 'force hq', 'headquarters', 'louis edet'], terms: ['force headquarters'] },
  { words: ['mopol', 'pmf', 'mobile police', 'mobile force'], terms: ['police mobile force'] },
];

export interface Expansion { terms: string[]; intents: string[]; pages: string[]; labels: string[]; corrected: string | null }

/** Expand the query: typo-corrected concept words → extra search terms, incident intents and relevant pages. */
export function expand(query: string): Expansion {
  const q = norm(query);
  const out: Expansion = { terms: [], intents: [], pages: [], labels: [], corrected: null };
  if (!q) return out;
  const words = q.split(' ');
  const phrases = new Set<string>([q, ...words]);
  for (let i = 0; i + 1 < words.length; i++) phrases.add(`${words[i]} ${words[i + 1]}`);
  let fix: { from: string; to: string; s: number } | null = null;
  for (const c of CONCEPTS) {
    let hit = 0, hitWord = '', hitPhrase = '';
    for (const w of c.words) {
      for (const p of phrases) {
        const s = p === w ? 1 : (p.length >= 4 && w.length >= 4) ? wordSim(p, w) : 0;
        if (s > hit) { hit = s; hitWord = w; hitPhrase = p; }
      }
    }
    if (hit >= 0.78) {
      out.terms.push(...(c.terms ?? []), ...(hit < 1 ? [hitWord] : []));
      out.intents.push(...(c.intents ?? []));
      out.pages.push(...(c.pages ?? []));
      if (c.label) out.labels.push(c.label);
      if (hit < 1 && (!fix || hit > fix.s)) fix = { from: hitPhrase, to: hitWord, s: hit };
    }
  }
  if (fix) out.corrected = q.replace(fix.from, fix.to);
  const uniq = <T,>(a: T[]) => Array.from(new Set(a));
  out.terms = uniq(out.terms).filter((t) => t !== q).slice(0, 6);
  out.intents = uniq(out.intents);
  out.pages = uniq(out.pages);
  out.labels = uniq(out.labels);
  return out;
}

export interface PageHit { kind: 'page' | 'action'; href: string; label: string; icon: string; hint?: string; score: number; run?: string }

export const ACTIONS: Array<{ label: string; href: string; icon: string; keywords: string; roles?: Role[]; run?: string }> = [
  { label: 'New alert', href: '/incidents?new=1', icon: 'plus', keywords: 'create report incident emergency log alert', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'DISPATCHER', 'OFFICER'] },
  { label: 'Alerts awaiting acknowledgement', href: '/incidents?filter=unacked', icon: 'clock', keywords: 'pending unattended waiting not acknowledged' },
  { label: 'Escalated alerts', href: '/incidents?filter=escalated', icon: 'escalation', keywords: 'escalated overdue' },
  { label: 'Add station', href: '/stations?new=1', icon: 'station', keywords: 'create division police post register gps', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'] },
  { label: 'Add officer', href: '/personnel?new=1', icon: 'officers', keywords: 'create personnel cop staff', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'] },
  { label: 'Add shift', href: '/rosters?new=1', icon: 'calendar', keywords: 'roster duty schedule', roles: ['SUPER_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'] },
  { label: 'Add user', href: '/users?new=1', icon: 'usercog', keywords: 'create account login', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'] },
  { label: 'Set up two-step login', href: '/security', icon: 'lock', keywords: '2fa authenticator otp enable' },
  { label: 'New recovery codes', href: '/security#codes', icon: 'key', keywords: 'backup emergency login codes regenerate' },
  { label: 'Switch access mode', href: '/platform', icon: 'shield', keywords: 'direct audited mode toggle', roles: ['SUPER_ADMIN'] },
  { label: 'Enter a zone', href: '/platform#zone', icon: 'zone', keywords: 'zone entry audited reason', roles: ['SUPER_ADMIN'] },
  { label: 'Edit map attribution', href: '/platform#map', icon: 'map', keywords: 'cistech map credit attribution', roles: ['SUPER_ADMIN'] },
  { label: 'Verify audit chain', href: '/audit?verify=1', icon: 'shield', keywords: 'tamper integrity hash check', roles: ['SUPER_ADMIN', 'AUDITOR'] },
  { label: 'Mark all alerts read', href: '/notifications?readall=1', icon: 'check', keywords: 'notifications clear read' },
  { label: 'Sign out', href: '#signout', icon: 'logout', keywords: 'logout log out exit', run: 'signout' },
];

export function rankPages(query: string, role: Role, ex: Expansion): PageHit[] {
  const q = norm(query);
  const hits: PageHit[] = [];
  for (const n of visibleNav(role)) {
    let s = Math.max(fuzzy(q, n.label), fuzzy(q, n.keywords) * 0.9);
    if (ex.pages.includes(n.href)) s = Math.max(s, 0.8);
    if (s >= 0.55) hits.push({ kind: 'page', href: n.href, label: n.label, icon: n.icon, score: s });
  }
  for (const a of ACTIONS) {
    if (a.roles && !a.roles.includes(role)) continue;
    let s = Math.max(fuzzy(q, a.label), fuzzy(q, a.keywords) * 0.88);
    if (a.href.includes('filter=unacked') && ex.intents.includes('unacked')) s = Math.max(s, 0.9);
    if (a.href.includes('filter=escalated') && ex.intents.includes('escalated')) s = Math.max(s, 0.9);
    if (s >= 0.6) hits.push({ kind: 'action', href: a.href, label: a.label, icon: a.icon, score: s, run: a.run });
  }
  // User guide sections (role-aware), linked by anchor.
  for (const d of visibleDocs(role)) {
    const s = Math.max(fuzzy(q, d.title), fuzzy(q, d.keywords) * 0.85);
    if (s >= 0.6) hits.push({ kind: 'page', href: `/docs#${d.id}`, label: `Guide: ${d.title}`, icon: 'book', score: s * 0.95 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 7);
}

const RECENT = 'npf_recent_searches';
export function recentSearches(): string[] { try { return JSON.parse(localStorage.getItem(RECENT) || '[]').slice(0, 8); } catch { return []; } }
export function pushRecent(q: string) {
  const v = q.trim(); if (v.length < 2) return;
  try { localStorage.setItem(RECENT, JSON.stringify([v, ...recentSearches().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8))); } catch { /* private mode */ }
}
export function clearRecent() { try { localStorage.removeItem(RECENT); } catch { /* ignore */ } }
