'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, Modal, NodeSelect, OrgNode, PageHeader, useApi } from '@/components/ui';
import { api, fmtAgo, Role, ROLE_LABEL } from '@/lib/api';

interface U { id: string; email: string; fullName: string; role: Role; totpEnabled: boolean; active: boolean; lockedUntil: string | null; lastLoginAt: string | null; scopeNode: { name: string }; activeDevice: { deviceLabel: string | null; lastSeenAt: string } | null }
const RANK: Record<Role, number> = { SUPER_ADMIN: 0, ZONE_ADMIN: 1, AUDITOR: 1, COMMAND_ADMIN: 2, AREA_ADMIN: 3, DPO: 4, UNIT_HEAD: 5, DISPATCHER: 5, OFFICER: 6 };

export default function UsersPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<U[]>('/users');
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const manage = (u: U) => !!me && me.role !== 'AUDITOR' && u.id !== me.id && (me.role === 'SUPER_ADMIN' || RANK[u.role] > RANK[me.role]);
  async function act(path: string, body: unknown, ok: string) {
    setErr(null); setMsg(null);
    try { await api(path, { method: 'POST', body }); setMsg(ok); void reload(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <div>
      <PageHeader title="Users">{me && me.role !== 'AUDITOR' && me.role !== 'UNIT_HEAD' && <button className="btn-primary" onClick={() => setCreating(true)}>Add user</button>}</PageHeader>
      <ErrorNote error={error || err} />
      {msg && <div className="notice mb-2">{msg}</div>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Scope</th><th>2-step</th><th>Active device</th><th>Status</th><th /></tr></thead>
          <tbody>{(data ?? []).map((u) => (
            <tr key={u.id}>
              <td><div className="font-medium text-navy">{u.fullName}</div><div className="text-xs text-gray-500">{u.email}</div></td>
              <td>{ROLE_LABEL[u.role]}</td><td>{u.scopeNode.name}</td>
              <td>{u.totpEnabled ? <span className="badge bg-green text-white">On</span> : '—'}</td>
              <td className="text-xs">{u.activeDevice ? `${u.activeDevice.deviceLabel ?? 'Device'} · ${fmtAgo(u.activeDevice.lastSeenAt)}` : '—'}</td>
              <td>{!u.active ? <span className="badge bg-gray-200 text-gray-700">Disabled</span> : u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <span className="badge bg-yellow text-ink">Locked</span> : <span className="badge bg-green-50 text-green">Active</span>}</td>
              <td className="whitespace-nowrap">{manage(u) && (<>
                {u.activeDevice && <button className="btn-ghost mr-1" onClick={() => act(`/users/${u.id}/force-logout`, { reason: 'Admin action' }, 'Signed out')}>Sign out</button>}
                {u.lockedUntil && <button className="btn-ghost mr-1" onClick={() => act(`/users/${u.id}/unlock`, {}, 'Unlocked')}>Unlock</button>}
                <button className="btn-ghost mr-1" onClick={() => act(`/users/${u.id}/active`, { active: !u.active }, u.active ? 'Disabled' : 'Enabled')}>{u.active ? 'Disable' : 'Enable'}</button>
                {me?.role === 'SUPER_ADMIN' && u.totpEnabled && <button className="btn-ghost" onClick={() => act(`/users/${u.id}/reset-totp`, { reason: 'Lost authenticator' }, '2-step reset')}>Reset 2-step</button>}
              </>)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => { setCreating(false); void reload(); }} />}
    </div>
  );
}

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { me } = useAuth();
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const { data: people } = useApi<Array<{ id: string; fullName: string; forceNumber: string; user: unknown }>>(me?.role === 'SUPER_ADMIN' ? null : '/personnel');
  const [f, setF] = useState({ email: '', fullName: '', role: 'OFFICER' as Role, scopeNodeId: '', password: '', personnelId: '' });
  const [err, setErr] = useState<string | null>(null);
  const roles = (Object.keys(ROLE_LABEL) as Role[]).filter((r) => me?.role === 'SUPER_ADMIN' || (RANK[r] > RANK[me!.role] && r !== 'AUDITOR'));
  async function save() {
    setErr(null);
    try { await api('/users', { method: 'POST', body: { ...f, personnelId: f.personnelId || undefined } }); onDone(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Add user" onClose={onClose}>
      <ErrorNote error={err} />
      <div className="flex flex-col gap-3">
        <div><label className="label">Full name</label><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></div>
        <div><label className="label">Email</label><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className="label">Role</label><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
        <div><label className="label">Scope (position)</label><NodeSelect nodes={nodes ?? []} value={f.scopeNodeId} onChange={(v) => setF({ ...f, scopeNodeId: v })} /></div>
        {people && <div><label className="label">Link personnel record (optional)</label><select className="input" value={f.personnelId} onChange={(e) => setF({ ...f, personnelId: e.target.value })}><option value="">None</option>{people.filter((p) => !p.user).map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.forceNumber})</option>)}</select></div>}
        <div><label className="label">Temporary password (min 12)</label><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
        <button className="btn-primary" disabled={!f.email || !f.fullName || !f.scopeNodeId || f.password.length < 12} onClick={save}>Create</button>
      </div>
    </Modal>
  );
}
