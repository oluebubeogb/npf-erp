/* eslint-disable no-console */
/**
 * End-to-end smoke test for a pilot/staging stack (requires SEED_PILOT_DATA=true with SEED_USER_PASSWORD).
 * Needs Node 18+ only (no npm packages). Run from any machine that can reach the API, e.g.:
 *   API_URL=https://api-npf.example.ng SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SEED_USER_PASSWORD=... node scripts/smoke-test.js
 * Env: API_URL (default http://localhost:4000), SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, SEED_USER_PASSWORD (optional SEED_EMAIL_DOMAIN, default beuden.com.ng)
 * TOTP secrets of accounts it enrols are kept in SMOKE_STATE_FILE (default /tmp/npf-smoke-secrets.json)
 * so the test can be re-run. Never run this against production.
 * It temporarily shortens P1 escalation timers and restores them at the end.
 */
const fs = require('fs');
const { randomUUID, createHmac } = require('crypto');

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) - same as authenticator apps. */
function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const authenticator = { generate: totp };
const ok2xx = (s) => s >= 200 && s < 300;

const API = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
const STATE = process.env.SMOKE_STATE_FILE || '/tmp/npf-smoke-secrets.json';
const SA_EMAIL = process.env.SUPER_ADMIN_EMAIL;
const SA_PW = process.env.SUPER_ADMIN_PASSWORD;
const PW = process.env.SEED_USER_PASSWORD
const DOMAIN = process.env.SEED_EMAIL_DOMAIN || 'beuden.com.ng';
const recovery = {};
const secrets = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const saveSecrets = () => fs.writeFileSync(STATE, JSON.stringify(secrets), { mode: 0o600 });

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}${extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 400) : ''}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { token, device, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (device) headers['X-Device-Id'] = device;
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}

async function login(email, password, device = 'dev-' + randomUUID()) {
  let r = await call('POST', '/auth/login', { body: { email, password, deviceId: device, deviceLabel: 'Pilot check ' + device.slice(0, 12) } });
  if (r.data?.status === 'ENROL_REQUIRED') {
    const e = await call('POST', '/auth/totp/enrol', { body: { enrolToken: r.data.enrolToken } });
    secrets[email] = e.data.secret; saveSecrets();
    r = await call('POST', '/auth/totp/activate', { device, body: { enrolToken: r.data.enrolToken, code: authenticator.generate(e.data.secret) } });
    if (Array.isArray(r.data?.recoveryCodes)) recovery[email] = r.data.recoveryCodes;
  } else if (r.data?.status === 'TOTP_REQUIRED') {
    const s = secrets[email] || (email === SA_EMAIL ? process.env.SUPER_ADMIN_TOTP_SECRET : undefined);
    if (!s) throw new Error(`No TOTP secret for ${email}; set it in ${STATE}`);
    r = await call('POST', '/auth/login', { body: { email, password, deviceId: device, totp: authenticator.generate(s) } });
  }
  if (r.data?.status !== 'OK') throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.data)}`);
  return { token: r.data.accessToken, refresh: r.data.refreshToken, device, email, password };
}
const ACCT = { dispatcher: 'fct.control', 'zone.admin': 'zone7.command', 'command.admin': 'fct.command', 'dpo.wuse': 'wuse.division',
  'dpo.garki': 'garki.division', officer1: 'musa.abubakar', officer3: 'tunde.bakare', auditor: 'audit.fhq' };
const D = (s) => `${ACCT[s] || s}@${DOMAIN}`;

async function main() {
  if (!SA_EMAIL || !SA_PW || !PW) throw new Error('Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD and SEED_USER_PASSWORD');
  console.log(`Smoke test against ${API}`);

  console.log('\n[1] Health');
  const h = await call('GET', '/health');
  check('health ok', h.status === 200 && h.data.db === 'up', h.data);
  console.log(`      kafka: ${h.data.kafka}`);

  console.log('\n[2] One device per user');
  const dA = await login(D('dispatcher'), PW, 'device-A-' + randomUUID());
  check('device A signed in', (await call('GET', '/auth/me', dA)).status === 200);
  const dB = await login(D('dispatcher'), PW, 'device-B-' + randomUUID());
  check('device B signed in', (await call('GET', '/auth/me', dB)).status === 200);
  check('device A access revoked after B login', (await call('GET', '/auth/me', dA)).status === 401);
  check('device A refresh rejected', (await call('POST', '/auth/refresh', { device: dA.device, body: { refreshToken: dA.refresh } })).status === 401);
  check('token with wrong device header rejected', (await call('GET', '/auth/me', { token: dB.token, device: 'other-device-123' })).status === 401);
  const sess = await call('GET', '/auth/sessions', dB);
  check('active session visible', sess.data?.current?.deviceId === dB.device, sess.data);

  console.log('\n[3] Rotating refresh + reuse detection');
  const r1 = await call('POST', '/auth/refresh', { device: dB.device, body: { refreshToken: dB.refresh } });
  check('refresh rotates', r1.status === 200 && r1.data.refreshToken && r1.data.refreshToken !== dB.refresh, r1.data);
  const reuse = await call('POST', '/auth/refresh', { device: dB.device, body: { refreshToken: dB.refresh } });
  check('old refresh token reuse rejected', reuse.status === 401);
  check('session revoked after reuse', (await call('GET', '/auth/me', { token: r1.data.accessToken, device: dB.device })).status === 401);
  const disp = await login(D('dispatcher'), PW);

  console.log('\n[4] Super Admin audited mode');
  const sa = await login(SA_EMAIL, SA_PW);
  let st = await call('GET', '/platform/state', sa);
  if (st.data.mode !== 'AUDITED') await call('PUT', '/platform/mode', { ...sa, body: { mode: 'AUDITED', reason: 'Platform check' } });
  st = await call('GET', '/platform/state', sa);
  check('mode is AUDITED', st.data.mode === 'AUDITED', st.data);
  check('incidents blocked without zone entry', (await call('GET', '/incidents', sa)).status === 403);
  const ov = await call('GET', '/overview', sa);
  check('overview is anonymised', ov.data?.anonymised === true && Array.isArray(ov.data.zones), ov.data);
  check('non-super-admin cannot switch mode', (await call('PUT', '/platform/mode', { ...disp, body: { mode: 'DIRECT' } })).status === 403);
  const tree = (await call('GET', '/hierarchy', sa)).data;
  const zone = tree.find((n) => n.code === 'Z7');
  check('zone entry needs a reason', (await call('POST', '/platform/zone-sessions', { ...sa, body: { zoneId: zone.id } })).status === 400);
  const ze = await call('POST', '/platform/zone-sessions', { ...sa, body: { zoneId: zone.id, reason: 'Platform check review of FCT readiness' } });
  check('zone entry with reason', ok2xx(ze.status) && ze.data.expiresAt, ze.data);
  check('incidents visible inside zone', (await call('GET', '/incidents', sa)).status === 200);
  await call('POST', `/platform/zone-sessions/${ze.data.id}/exit`, sa);
  check('blocked again after exit', (await call('GET', '/incidents', sa)).status === 403);
  const em = await call('POST', '/platform/zone-sessions', { ...sa, body: { zoneId: zone.id, emergency: true } });
  check('emergency entry flagged for review', ok2xx(em.status) && em.data.reviewRequired === true, em.data);
  await call('POST', `/platform/zone-sessions/${em.data.id}/reason`, { ...sa, body: { reason: 'Platform check emergency reason recorded' } });
  await call('POST', `/platform/zone-sessions/${em.data.id}/exit`, sa);
  const zadmin = await login(D('zone.admin'), PW);
  const zn = await call('GET', '/notifications', zadmin);
  check('zone admin notified of entry', zn.data.some((n) => n.type === 'zone_entry'), zn.data);

  console.log('\n[5] Escalation rules (temporarily shortened)');
  const cadmin = await login(D('command.admin'), PW);
  const original = (await call('GET', '/escalation/rules', cadmin)).data.filter((r) => r.active)
    .map(({ priority, level, afterSeconds, target, active }) => ({ priority, level, afterSeconds, target, active }));
  const fast = original.map((r) => r.priority === 'P1' ? { ...r, afterSeconds: [10, 20, 30][r.level - 1] ?? r.afterSeconds } : r);
  const put = await call('PUT', '/escalation/rules', { ...cadmin, body: { rules: fast } });
  check('rules updated', put.status === 200, put.data);

  try {
    console.log('\n[6] Incident: intake -> suggestion -> routing');
    const inc = await call('POST', '/incidents', { ...disp, body: { category: 'Armed robbery', priority: 'P1', description: 'Platform check: robbery in progress near Garki market', lat: 9.0345, lng: 7.4905, locationEstimated: false, address: 'Garki market' } });
    check('incident created', ok2xx(inc.status) && inc.data.ref, inc.data);
    const garki = (await call('GET', '/stations', disp)).data.find((s) => s.officialCode === 'FCT-GARKI-DIV');
    const wuse = (await call('GET', '/stations', disp)).data.find((s) => s.officialCode === 'FCT-WUSE-DIV');
    check('suggested Garki Division by AOR', inc.data.suggestedStationId === garki.id && inc.data.candidates[0].inAor === true, inc.data.candidates);
    const ovr = await call('POST', `/incidents/${inc.data.id}/route`, { ...disp, body: { stationId: wuse.id } });
    check('override without reason rejected', ovr.status === 400);
    const routed = await call('POST', `/incidents/${inc.data.id}/route`, { ...disp, body: { stationId: garki.id } });
    check('dispatcher confirmed routing', ok2xx(routed.status) && routed.data.status === 'AWAITING_ACK', routed.data);
    const wdpo = await login(D('dpo.wuse'), PW);
    check('Wuse DPO cannot see Garki incident (scope)', (await call('GET', `/incidents/${inc.data.id}`, wdpo)).status === 403);

    console.log('\n[7] Escalation worker (waiting ~14s for level 1)');
    await sleep(14000);
    let d = await call('GET', `/incidents/${inc.data.id}`, disp);
    check('escalation fired (level >= 1)', d.data.escalationLevel >= 1 && d.data.events.some((e) => e.type === 'ESCALATED'), { level: d.data.escalationLevel, events: d.data.events.map((e) => e.type) });
    const dpo = await login(D('dpo.garki'), PW);
    const dn = await call('GET', '/notifications', dpo);
    check('DPO received escalation notification', dn.data.some((n) => n.type === 'escalation'), dn.data.map((n) => n.type));

    console.log('\n[8] Acknowledge -> assign -> accept -> close');
    const ack = await call('POST', `/incidents/${inc.data.id}/acknowledge`, dpo);
    check('DPO acknowledged', ack.data?.status === 'ACKNOWLEDGED', ack.data);
    const people = (await call('GET', '/personnel', dpo)).data;
    const o1 = people.find((p) => p.forceNumber === 'AP 431207');
    check('personnel list hides next-of-kin', o1 && o1.nextOfKinEnc === undefined && o1.hasNextOfKin === true, o1);
    const asg = await call('POST', `/incidents/${inc.data.id}/assign`, { ...dpo, body: { personnelIds: [o1.id] } });
    check('officer assigned', asg.data?.incident?.status === 'ASSIGNED', asg.data);
    const off = await login(D('officer1'), PW);
    d = await call('GET', `/incidents/${inc.data.id}`, dpo);
    const acc = await call('POST', `/incidents/${inc.data.id}/assignments/${d.data.assignments[0].id}/respond`, { ...off, body: { accept: true } });
    check('officer accepted', ok2xx(acc.status), acc.data);
    for (const s of ['EN_ROUTE', 'ON_SCENE', 'RESOLVED']) {
      const r = await call('POST', `/incidents/${inc.data.id}/status`, { ...off, body: { status: s } });
      check(`status -> ${s}`, r.data?.status === s, r.data);
    }
    check('officer cannot close P1 (review rule)', (await call('POST', `/incidents/${inc.data.id}/status`, { ...off, body: { status: 'CLOSED', outcomeCode: 'ARREST' } })).status === 403);
    const cl = await call('POST', `/incidents/${inc.data.id}/status`, { ...dpo, body: { status: 'CLOSED', outcomeCode: 'ARREST_MADE' } });
    check('DPO closed with outcome', cl.data?.status === 'CLOSED', cl.data);
    d = await call('GET', `/incidents/${inc.data.id}`, dpo);
    check('escalation stopped after ack', d.data.escalationLevel === 1 || d.data.events.filter((e) => e.type === 'ESCALATED').length <= 1, d.data.escalationLevel);
    const nok = await call('POST', `/personnel/${o1.id}/next-of-kin/view`, { ...dpo, body: { reason: 'Platform check welfare check' } });
    check('DPO can decrypt next-of-kin with reason', nok.data?.nextOfKin?.[0]?.relationship === 'Spouse', nok.data);
    check('officer cannot read next-of-kin', (await call('POST', `/personnel/${o1.id}/next-of-kin/view`, { ...off, body: { reason: 'curious' } })).status === 403);

    console.log('\n[9] Audit');
    const aud = await login(D('auditor'), PW);
    const log = await call('GET', '/audit?take=200', aud);
    const actions = new Set(log.data.map((a) => a.action));
    for (const a of ['auth.device_switch', 'auth.refresh_reuse_detected', 'platform.zone_entry', 'platform.zone_entry_emergency', 'incident.routed', 'incident.escalated', 'incident.acknowledged']) {
      check(`audit has ${a}`, actions.has(a));
    }
    check('auditor is read-only', (await call('POST', '/incidents', { ...aud, body: { category: 'x', priority: 'P4', description: 'xyz', address: 'x' } })).status === 403);
    const v = await call('GET', '/audit/verify', aud);
    check('audit hash chain verifies', v.data?.ok === true, v.data);

    console.log('\n[10] Lockout and force logout');
    for (let i = 0; i < 5; i++) await call('POST', '/auth/login', { body: { email: D('officer3'), password: 'wrong-password-123', deviceId: 'lockout-device-1' } });
    const locked = await call('POST', '/auth/login', { body: { email: D('officer3'), password: PW, deviceId: 'lockout-device-1' } });
    check('account locked after 5 failures', locked.status === 403, locked.data);
    const users = (await call('GET', '/users', cadmin)).data;
    const o3 = users.find((u) => u.email === D('officer3'));
    check('admin unlock', ok2xx((await call('POST', `/users/${o3.id}/unlock`, cadmin)).status));
    const o1u = users.find((u) => u.email === D('officer1'));
    check('admin force logout', ok2xx((await call('POST', `/users/${o1u.id}/force-logout`, { ...cadmin, body: { reason: 'Platform check' } })).status));
    check('forced-out officer token rejected', (await call('GET', '/auth/me', off)).status === 401);
  } finally {
    const back = await call('PUT', '/escalation/rules', { ...cadmin, body: { rules: original } });
    check('rules restored', back.status === 200, back.data);
  }

  console.log('\n[11] Smart search scope');
  const sq = async (who, q, terms) => (await call('GET', `/search/suggest?q=${encodeURIComponent(q)}${terms ? `&terms=${encodeURIComponent(terms)}` : ''}`, who)).data?.results ?? [];
  const gdpo = await login(D('dpo.garki'), PW);
  const wdpo2 = await login(D('dpo.wuse'), PW);
  const gMusa = await sq(gdpo, 'Musa Abubakar');
  check('Garki DPO finds own officer (Musa Abubakar)', gMusa.some((r) => r.type === 'officer' && /Musa Abubakar/.test(r.title)), gMusa);
  const wMusa = await sq(wdpo2, 'Musa Abubakar');
  check('Wuse DPO cannot find Garki officer in search (scope)', !wMusa.some((r) => r.type === 'officer' && /Musa Abubakar/.test(r.title)), wMusa);
  const typo = await sq(gdpo, 'musa abbakar');
  check('typo still suggests the officer', typo.some((r) => /Musa Abubakar/.test(r.title)), typo);
  check('officer cannot list users through search', !(await sq(await login(D('officer1'), PW), 'command')).some((r) => r.type === 'user'));
  check('search needs sign-in', (await call('GET', '/search/suggest?q=garki')).status === 401);

  console.log('\n[12] Two-step login and recovery codes');
  const rcEmail = D('dpo.garki'); // DPO must use 2-step login, so a reset lands on re-enrolment
  const codes = recovery[rcEmail];
  if (codes) {
    check('10 recovery codes issued when 2-step login is enabled', codes.length === 10 && new Set(codes).size === 10, codes.length);
    const first = await call('POST', '/auth/login', { body: { email: rcEmail, password: PW, deviceId: 'rc-' + randomUUID(), recoveryCode: codes[0] } });
    check('recovery code signs in', first.data?.status === 'OK', first.data);
    check('recovery codes left reported (9)', first.data?.recoveryCodesLeft === 9, first.data?.recoveryCodesLeft);
    const again = await call('POST', '/auth/login', { body: { email: rcEmail, password: PW, deviceId: 'rc-' + randomUUID(), recoveryCode: codes[0] } });
    check('same recovery code rejected the second time', again.data?.status !== 'OK' && again.status === 401, again.data);
    const me = { token: first.data.accessToken };
    const st2 = await call('GET', '/auth/2fa', me);
    check('security page shows 9 codes left', st2.data?.recoveryCodesLeft === 9, st2.data);
    const badRegen = await call('POST', '/auth/2fa/recovery-codes', { ...me, body: { code: '000000' } });
    check('new codes refused without a valid authenticator code', badRegen.status === 401 || badRegen.status === 400, badRegen.data);
    const regen = await call('POST', '/auth/2fa/recovery-codes', { ...me, body: { code: authenticator.generate(secrets[rcEmail]) } });
    check('new codes issued with authenticator code', Array.isArray(regen.data?.recoveryCodes) && regen.data.recoveryCodes.length === 10, regen.data);
    const oldSet = await call('POST', '/auth/login', { body: { email: rcEmail, password: PW, deviceId: 'rc-' + randomUUID(), recoveryCode: codes[1] } });
    check('old batch no longer works after regenerate', oldSet.data?.status !== 'OK', oldSet.data);

    const sa2 = await login(SA_EMAIL, SA_PW);
    const target = (await call('GET', '/users', sa2)).data.find((u) => u.email === rcEmail);
    const rst = await call('POST', `/users/${target.id}/reset-totp`, { ...sa2, body: { reason: 'Platform check: lost authenticator' } });
    check('super admin resets 2-step login', ok2xx(rst.status), rst.data);
    const after = await call('POST', '/auth/login', { body: { email: rcEmail, password: PW, deviceId: 'rc-' + randomUUID(), recoveryCode: regen.data.recoveryCodes[0] } });
    check('recovery codes removed by admin reset (re-enrolment required)', after.data?.status === 'ENROL_REQUIRED', after.data);
    delete secrets[rcEmail]; saveSecrets();
    const relog = await login(rcEmail, PW);
    check('user enrols again after reset', !!relog.token);
    check('fresh enrolment issues 10 new recovery codes', recovery[rcEmail]?.length === 10);
    const aud2 = await login(D('auditor'), PW);
    const alog = await call('GET', '/audit?take=300', aud2);
    check('audit has auth.recovery_code_used', alog.data.some((a) => a.action === 'auth.recovery_code_used'));
    check('audit has user.totp_reset', alog.data.some((a) => a.action === 'user.totp_reset'));
  } else {
    console.log(`  SKIP  recovery code checks (no freshly issued codes for ${rcEmail} in this run; remove its entry from ${STATE} after a Super Admin 2-step reset to re-run enrolment)`);
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('Smoke test error:', e.message); process.exit(2); });
