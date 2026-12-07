'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Icon } from '@/components/Icon';
import { Card, Empty, ErrorNote, Field, Notice, OrgNode, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';
import { ATTRIBUTION_MAX, DEFAULT_ATTRIBUTION, sanitizeAttribution } from '@/lib/map/attribution';
import { setAttribution } from '@/lib/map/attributionControl';

interface ZS { id: string; zoneName?: string; reason: string | null; emergency: boolean; reviewRequired: boolean; startedAt: string; expiresAt: string; endedAt: string | null; user: { fullName: string } }

export default function PlatformPage() {
  const { me, platform, reload } = useAuth();
  const sessions = useApi<ZS[]>('/platform/zone-sessions');
  const sa = me?.role === 'SUPER_ADMIN';
  const nodes = useApi<OrgNode[]>(sa ? '/hierarchy' : null);
  const attr = useApi<{ html: string | null }>(sa ? '/platform/map-attribution' : null);
  const [modeReason, setModeReason] = useState('');
  const [mins, setMins] = useState(platform?.zoneSessionMinutes ?? 120);
  const [zone, setZone] = useState({ zoneId: '', reason: '', emergency: false });
  const [late, setLate] = useState('');
  const [html, setHtml] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const zs = platform?.zoneSession;
  useEffect(() => { if (attr.data) setHtml(attr.data.html || DEFAULT_ATTRIBUTION); }, [attr.data]);
  useEffect(() => { if (platform) setMins(platform.zoneSessionMinutes); }, [platform?.zoneSessionMinutes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = window.location.hash.slice(1); if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200); }, []);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setErr(null); setMsg(null);
    try { await fn(); setMsg(ok); await reload(); void sessions.reload(); } catch (e) { setErr((e as Error).message); }
  }
  const saveAttr = (value: string) => act(async () => { await api('/platform/map-attribution', { method: 'PUT', body: { html: value } }); setAttribution(sanitizeAttribution(value) || DEFAULT_ATTRIBUTION); setHtml(value || DEFAULT_ATTRIBUTION); }, 'Map attribution updated');

  return (
    <div>
      <PageHeader title="Platform access" subtitle="How Super Admin reaches zone data, and who entered which zone" icon="shield" />
      <div className="stack">
        <ErrorNote error={err || sessions.error} />
        {msg && <Notice tone="ok">{msg}</Notice>}
        {sa && platform && (
          <div className="grid-cards lg:grid-cols-2">
            <Card title="Access mode" icon="lock">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['DIRECT', 'AUDITED'] as const).map((m) => (
                  <div key={m} className={`rounded-2xl border p-4 transition ${platform.mode === m ? 'border-amber-200 bg-amber-50 ring-1 ring-amber-200' : 'border-gray-200'}`}>
                    <div className="mb-2 flex items-center gap-2"><span className={`icon-tile h-8 w-8 ${platform.mode === m ? 'icon-tile-active' : ''}`}><Icon name={m === 'DIRECT' ? 'bolt' : 'eye'} className="h-4 w-4" /></span><span className={`font-semibold ${platform.mode === m ? 'text-royal' : 'text-navy'}`}>{m === 'DIRECT' ? 'Direct' : 'Audited'}</span>{platform.mode === m && <span className="chip-green ml-auto">Current</span>}</div>
                    <p className="text-xs text-gray-500">{m === 'DIRECT' ? 'All zones open. Every action logged.' : 'Counts only nationally. Enter a zone with a reason to see records.'}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input className="input" placeholder="Reason for switching" value={modeReason} onChange={(e) => setModeReason(e.target.value)} />
                <button className="btn-primary shrink-0" onClick={() => act(() => api('/platform/mode', { method: 'PUT', body: { mode: platform.mode === 'DIRECT' ? 'AUDITED' : 'DIRECT', reason: modeReason || undefined } }), 'Mode switched')}>Switch to {platform.mode === 'DIRECT' ? 'Audited' : 'Direct'}</button>
              </div>
              <div className="mt-4 flex items-end gap-2 border-t border-gray-100 pt-4">
                <Field label="Zone session length (minutes)" className="flex-1"><input type="number" className="input" value={mins} onChange={(e) => setMins(parseInt(e.target.value, 10) || 0)} /></Field>
                <button className="btn-ghost" onClick={() => act(() => api('/platform/settings', { method: 'PUT', body: { zoneSessionMinutes: mins } }), 'Saved')}>Save</button>
              </div>
            </Card>
            <div id="zone" className="scroll-mt-24">
              <Card title="Zone entry" icon="zone">
                {platform.mode !== 'AUDITED' ? <Empty icon="zone" title="Not needed in Direct mode">Switch to Audited mode to work zone by zone.</Empty> : zs ? (
                  <div className="flex flex-col gap-3">
                    <div className="rounded-2xl bg-navy p-4 text-white"><div className="text-xs text-white/60">You are in</div><div className="text-lg font-semibold">{zs.zoneName}</div><div className="text-xs text-white/70">until {fmtTime(zs.expiresAt)}</div></div>
                    {zs.emergency && !zs.reason && (<div className="flex gap-2"><input className="input" placeholder="Record the emergency reason" value={late} onChange={(e) => setLate(e.target.value)} /><button className="btn-urgent" disabled={late.length < 10} onClick={() => act(() => api(`/platform/zone-sessions/${zs.id}/reason`, { method: 'POST', body: { reason: late } }), 'Reason recorded')}>Save</button></div>)}
                    <button className="btn-ghost self-start" onClick={() => act(() => api(`/platform/zone-sessions/${zs.id}/exit`, { method: 'POST' }), 'Exited zone')}><Icon name="logout" className="h-4 w-4" />Exit zone</button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <Combobox options={(nodes.data ?? []).filter((n) => n.type === 'ZONE').map((n) => ({ value: n.id, label: n.name, sub: n.code }))} value={zone.zoneId} onChange={(v) => setZone({ ...zone, zoneId: v })} placeholder="Search zones…" emptyText="No zone matches" ariaLabel="Zone" />
                    <textarea className="input min-h-[80px]" placeholder="Reason (at least 10 characters)" value={zone.reason} onChange={(e) => setZone({ ...zone, reason: e.target.value })} />
                    <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" className="h-4 w-4 accent-[#0E0E80]" checked={zone.emergency} onChange={(e) => setZone({ ...zone, emergency: e.target.checked })} />Emergency entry (reason later, flagged for review)</label>
                    <button className={zone.emergency ? 'btn-urgent' : 'btn-primary'} disabled={!zone.zoneId || (!zone.emergency && zone.reason.length < 10)} onClick={() => act(() => api('/platform/zone-sessions', { method: 'POST', body: { zoneId: zone.zoneId, reason: zone.reason || undefined, emergency: zone.emergency } }), 'Entered zone. Zone admins notified.')}>Enter zone</button>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
        {sa && (
          <div id="map" className="scroll-mt-24">
            <Card title="Map attribution" icon="map" actions={<button className="btn-quiet btn-sm" onClick={() => saveAttr('')}><Icon name="refresh" className="h-3.5 w-3.5" />Reset to default</button>}>
              <div className="grid-cards lg:grid-cols-2">
                <Field label="Attribution (links allowed)"><textarea className="input min-h-[110px] font-mono text-xs" maxLength={ATTRIBUTION_MAX} value={html} onChange={(e) => setHtml(e.target.value)} /></Field>
                <div><span className="label">Preview</span><div className="cis-map-attrib-preview rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600" dangerouslySetInnerHTML={{ __html: sanitizeAttribution(html) || DEFAULT_ATTRIBUTION }} /><p className="hint">Only links and simple text formatting are kept. Shown on every map.</p></div>
              </div>
              <div className="mt-3 flex justify-end"><button className="btn-primary" disabled={!html.trim()} onClick={() => saveAttr(html)}>Save attribution</button></div>
            </Card>
          </div>
        )}
        <div className="card rtable-wrap">
          <div className="mb-3 flex items-center gap-3"><span className="icon-tile"><Icon name="history" /></span><h2 className="card-title">Zone entry history</h2></div>
          {!sessions.data ? <SkeletonRows /> : !sessions.data.length ? <Empty icon="history" title="No zone entries yet" /> : (
            <table className="table rtable"><thead><tr><th>Who</th><th>Zone</th><th>Reason</th><th>Started</th><th>Ended</th><th>Review</th></tr></thead>
              <tbody>{sessions.data.map((s) => (
                <tr key={s.id}><td data-label="Who" className="font-medium text-navy">{s.user.fullName}</td><td data-label="Zone">{s.zoneName}</td><td data-label="Reason">{s.emergency && <span className="chip-amber mr-1">Emergency</span>}{s.reason || '—'}</td><td data-label="Started">{fmtTime(s.startedAt)}</td><td data-label="Ended">{fmtTime(s.endedAt ?? (new Date(s.expiresAt) < new Date() ? s.expiresAt : null))}</td>
                  <td data-label="Review">{s.reviewRequired ? (me?.role === 'AUDITOR' ? <button className="btn-ghost btn-sm" onClick={() => act(() => api(`/platform/zone-sessions/${s.id}/review`, { method: 'POST', body: { note: 'Reviewed' } }), 'Marked reviewed')}>Mark reviewed</button> : <span className="chip-amber">Pending</span>) : <span className="chip-gray">—</span>}</td></tr>
              ))}</tbody></table>
          )}
        </div>
      </div>
    </div>
  );
}
