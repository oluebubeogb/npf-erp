'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, Modal, NodeSelect, OrgNode, PageHeader, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Shift { id: string; role: string; startsAt: string; endsAt: string; personnel: { id: string; fullName: string; rank: string; forceNumber: string }; orgNode: { id: string; name: string } }

export default function RostersPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Shift[]>('/rosters/shifts');
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = Date.now();
  const canEdit = me && ['SUPER_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'].includes(me.role);
  const live = (data ?? []).filter((s) => new Date(s.startsAt).getTime() <= now && new Date(s.endsAt).getTime() > now);
  return (
    <div>
      <PageHeader title="Duty rosters">{canEdit && <button className="btn-primary" onClick={() => setCreating(true)}>Add shift</button>}</PageHeader>
      <ErrorNote error={error || err} />
      <div className="card mb-4"><h2 className="h2 mb-2">On duty now <span className="badge bg-green text-white">{live.length}</span></h2>
        {!live.length ? <p className="alert-warn">No one on duty in your scope — stations are not dispatch-ready.</p> : (
          <div className="flex flex-wrap gap-2">{live.map((s) => <span key={s.id} className="rounded border border-green bg-green-50 px-2 py-1 text-sm">{s.personnel.rank} {s.personnel.fullName} · {s.orgNode.name} · {s.role.replace('_', ' ').toLowerCase()} · until {new Date(s.endsAt).toLocaleTimeString('en-NG', { timeStyle: 'short' })}</span>)}</div>
        )}
      </div>
      <div className="card overflow-x-auto"><h2 className="h2 mb-2">Shifts (last 12h – next 48h)</h2>
        <table className="table"><thead><tr><th>Officer</th><th>Station/unit</th><th>Role</th><th>Start</th><th>End</th><th /></tr></thead>
          <tbody>{(data ?? []).map((s) => (
            <tr key={s.id}><td>{s.personnel.rank} {s.personnel.fullName}</td><td>{s.orgNode.name}</td><td>{s.role.replace('_', ' ').toLowerCase()}</td><td>{fmtTime(s.startsAt)}</td><td>{fmtTime(s.endsAt)}</td>
              <td>{canEdit && new Date(s.endsAt).getTime() > now && <button className="btn-ghost" onClick={async () => { try { await api(`/rosters/shifts/${s.id}/end`, { method: 'POST' }); void reload(); } catch (e) { setErr((e as Error).message); } }}>End</button>}</td></tr>
          ))}</tbody></table>
      </div>
      {creating && <CreateShift onClose={() => setCreating(false)} onDone={() => { setCreating(false); void reload(); }} />}
    </div>
  );
}

function toLocal(d: Date) { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }

function CreateShift({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const { data: people } = useApi<Array<{ id: string; fullName: string; rank: string; orgNode: { id: string; name: string } }>>('/personnel');
  const start = new Date(); start.setMinutes(0, 0, 0);
  const [f, setF] = useState({ orgNodeId: '', personnelId: '', role: 'RESPONDER', startsAt: toLocal(start), endsAt: toLocal(new Date(start.getTime() + 8 * 3600_000)) });
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setErr(null);
    try { await api('/rosters/shifts', { method: 'POST', body: { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString() } }); onDone(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Add shift" onClose={onClose}>
      <ErrorNote error={err} />
      <div className="flex flex-col gap-3">
        <div><label className="label">Station / unit</label><NodeSelect nodes={nodes ?? []} types={['DIVISION', 'POST', 'UNIT', 'SPECIAL_FORMATION']} value={f.orgNodeId} onChange={(v) => setF({ ...f, orgNodeId: v })} /></div>
        <div><label className="label">Officer</label><select className="input" value={f.personnelId} onChange={(e) => setF({ ...f, personnelId: e.target.value })}><option value="">Select…</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.rank} {p.fullName} ({p.orgNode.name})</option>)}</select></div>
        <div><label className="label">Role</label><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="DUTY_DESK">Duty desk</option><option value="RESPONDER">Responder</option><option value="SUPERVISOR">Supervisor</option></select></div>
        <div className="grid grid-cols-2 gap-2"><div><label className="label">Start</label><input type="datetime-local" className="input" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div><div><label className="label">End</label><input type="datetime-local" className="input" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div></div>
        <button className="btn-primary" disabled={!f.orgNodeId || !f.personnelId} onClick={save}>Save shift</button>
      </div>
    </Modal>
  );
}
