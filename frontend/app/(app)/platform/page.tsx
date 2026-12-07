'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, OrgNode, PageHeader, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface ZS { id: string; zoneName?: string; reason: string | null; emergency: boolean; reviewRequired: boolean; startedAt: string; expiresAt: string; endedAt: string | null; user: { fullName: string } }

export default function PlatformPage() {
  const { me, platform, reload } = useAuth();
  const sessions = useApi<ZS[]>('/platform/zone-sessions');
  const nodes = useApi<OrgNode[]>(me?.role === 'SUPER_ADMIN' ? '/hierarchy' : null);
  const [modeReason, setModeReason] = useState('');
  const [mins, setMins] = useState(platform?.zoneSessionMinutes ?? 120);
  const [zone, setZone] = useState({ zoneId: '', reason: '', emergency: false });
  const [late, setLate] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const zs = platform?.zoneSession;
  async function act(fn: () => Promise<unknown>, ok: string) {
    setErr(null); setMsg(null);
    try { await fn(); setMsg(ok); await reload(); void sessions.reload(); } catch (e) { setErr((e as Error).message); }
  }
  const sa = me?.role === 'SUPER_ADMIN';
  return (
    <div>
      <PageHeader title="Platform access" />
      <ErrorNote error={err || sessions.error} />{msg && <div className="notice mb-2">{msg}</div>}
      {sa && platform && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card flex flex-col gap-3">
            <h2 className="h2">Super Admin mode</h2>
            <div className="flex gap-2">
              {(['DIRECT', 'AUDITED'] as const).map((m) => (
                <div key={m} className={`flex-1 rounded-md border p-3 text-sm ${platform.mode === m ? 'border-royal bg-royal text-white' : 'border-gray-200'}`}>
                  <div className="font-semibold">{m === 'DIRECT' ? 'Direct access' : 'Zone-by-zone audited'}</div>
                  <div className="text-xs opacity-80">{m === 'DIRECT' ? 'All zones, every action logged.' : 'Anonymised national view; enter a zone with a reason.'}</div>
                </div>
              ))}
            </div>
            <input className="input" placeholder="Reason for switching" value={modeReason} onChange={(e) => setModeReason(e.target.value)} />
            <button className="btn-primary" onClick={() => act(() => api('/platform/mode', { method: 'PUT', body: { mode: platform.mode === 'DIRECT' ? 'AUDITED' : 'DIRECT', reason: modeReason || undefined } }), 'Mode switched')}>Switch to {platform.mode === 'DIRECT' ? 'Audited' : 'Direct'}</button>
            <div className="flex items-end gap-2"><div className="flex-1"><label className="label">Zone session length (minutes)</label><input type="number" className="input" value={mins} onChange={(e) => setMins(parseInt(e.target.value, 10) || 0)} /></div>
              <button className="btn-ghost" onClick={() => act(() => api('/platform/settings', { method: 'PUT', body: { zoneSessionMinutes: mins } }), 'Saved')}>Save</button></div>
          </div>
          {platform.mode === 'AUDITED' && (
            <div className="card flex flex-col gap-3">
              <h2 className="h2">Zone entry</h2>
              {zs ? (<>
                <p className="text-sm">In <strong>{zs.zoneName}</strong> until {fmtTime(zs.expiresAt)}.</p>
                {zs.emergency && !zs.reason && (<div className="flex gap-2"><input className="input" placeholder="Record emergency reason" value={late} onChange={(e) => setLate(e.target.value)} /><button className="btn-urgent" disabled={late.length < 10} onClick={() => act(() => api(`/platform/zone-sessions/${zs.id}/reason`, { method: 'POST', body: { reason: late } }), 'Reason recorded')}>Save</button></div>)}
                <button className="btn-primary" onClick={() => act(() => api(`/platform/zone-sessions/${zs.id}/exit`, { method: 'POST' }), 'Exited zone')}>Exit zone</button>
              </>) : (<>
                <select className="input" value={zone.zoneId} onChange={(e) => setZone({ ...zone, zoneId: e.target.value })}><option value="">Select zone…</option>{(nodes.data ?? []).filter((n) => n.type === 'ZONE').map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
                <textarea className="input" placeholder="Reason (min 10 characters)" value={zone.reason} onChange={(e) => setZone({ ...zone, reason: e.target.value })} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={zone.emergency} onChange={(e) => setZone({ ...zone, emergency: e.target.checked })} /> Emergency entry (reason later, flagged for review)</label>
                <button className={zone.emergency ? 'btn-urgent' : 'btn-primary'} disabled={!zone.zoneId || (!zone.emergency && zone.reason.length < 10)} onClick={() => act(() => api('/platform/zone-sessions', { method: 'POST', body: { zoneId: zone.zoneId, reason: zone.reason || undefined, emergency: zone.emergency } }), 'Entered zone. Zone admins notified.')}>Enter zone</button>
              </>)}
            </div>
          )}
        </div>
      )}
      <div className="card mt-4 overflow-x-auto">
        <h2 className="h2 mb-2">Zone entry history</h2>
        <table className="table"><thead><tr><th>Who</th><th>Zone</th><th>Reason</th><th>Started</th><th>Ended</th><th>Review</th></tr></thead>
          <tbody>{(sessions.data ?? []).map((s) => (
            <tr key={s.id}><td>{s.user.fullName}</td><td>{s.zoneName}</td><td>{s.emergency && <span className="badge mr-1 bg-yellow text-ink">Emergency</span>}{s.reason || '—'}</td><td>{fmtTime(s.startedAt)}</td><td>{fmtTime(s.endedAt ?? (new Date(s.expiresAt) < new Date() ? s.expiresAt : null))}</td>
              <td>{s.reviewRequired ? (me?.role === 'AUDITOR' ? <button className="btn-ghost" onClick={() => act(() => api(`/platform/zone-sessions/${s.id}/review`, { method: 'POST', body: { note: 'Reviewed' } }), 'Marked reviewed')}>Mark reviewed</button> : <span className="badge bg-yellow text-ink">Pending</span>) : '—'}</td></tr>
          ))}</tbody></table>
      </div>
    </div>
  );
}
