'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Empty, ErrorNote, Field, Modal, NodeSelect, Notice, OrgNode, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtAgo, Role, ROLE_LABEL } from '@/lib/api';

interface U { id: string; email: string; fullName: string; role: Role; totpEnabled: boolean; active: boolean; lockedUntil: string | null; lastLoginAt: string | null; scopeNode: { name: string }; activeDevice: { deviceLabel: string | null; lastSeenAt: string } | null }
const RANK: Record<Role, number> = { SUPER_ADMIN: 0, ZONE_ADMIN: 1, AUDITOR: 1, COMMAND_ADMIN: 2, AREA_ADMIN: 3, DPO: 4, UNIT_HEAD: 5, DISPATCHER: 5, OFFICER: 6 };

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const { data, error, reload } = useApi<U[]>('/users');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const manage = (u: U) => !!me && me.role !== 'AUDITOR' && u.id !== me.id && (me.role === 'SUPER_ADMIN' || RANK[u.role] > RANK[me.role]);
  async function act(path: string, body: unknown, ok: string) {
    setErr(null); setMsg(null);
    try { await api(path, { method: 'POST', body }); setMsg(ok); void reload(); } catch (e) { setErr((e as Error).message); }
  }
  const rows = (data ?? []).filter((u) => !q || `${u.fullName} ${u.email} ${ROLE_LABEL[u.role]} ${u.scopeNode.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageHeader title="Users" subtitle={data ? `${data.length} accounts · ${data.filter((u) => u.totpEnabled).length} with 2-step login` : undefined} icon="usercog">
        {me && me.role !== 'AUDITOR' && me.role !== 'UNIT_HEAD' && <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />Add user</button>}
      </PageHeader>
      <div className="stack">
        <div className="relative sm:w-80"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Name, email, role or scope" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <ErrorNote error={error || err} />
        {msg && <Notice tone="ok">{msg}</Notice>}
        <div className="card rtable-wrap">
          {!data ? <SkeletonRows /> : !rows.length ? <Empty icon="usercog" title="No users found" /> : (
            <table className="table rtable">
              <thead><tr><th>User</th><th>Role</th><th>Scope</th><th>2-step</th><th>Device</th><th>Status</th><th /></tr></thead>
              <tbody>{rows.map((u) => {
                const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                return (
                  <tr key={u.id}>
                    <td data-label="User"><div className="flex items-center gap-3"><Avatar name={u.fullName} /><div className="min-w-0"><div className="font-medium text-navy">{u.fullName}</div><div className="truncate text-xs text-gray-500">{u.email}</div></div></div></td>
                    <td data-label="Role"><span className="chip-blue">{ROLE_LABEL[u.role]}</span></td>
                    <td data-label="Scope">{u.scopeNode.name}</td>
                    <td data-label="2-step">{u.totpEnabled ? <span className="chip-green"><Icon name="shield" className="h-3 w-3" />On</span> : <span className="chip-gray">Off</span>}</td>
                    <td data-label="Device" className="text-xs">{u.activeDevice ? `${u.activeDevice.deviceLabel ?? 'Device'} · ${fmtAgo(u.activeDevice.lastSeenAt)}` : <span className="text-gray-400">Signed out</span>}</td>
                    <td data-label="Status">{!u.active ? <span className="chip-gray">Disabled</span> : locked ? <span className="chip-amber">Locked</span> : <span className="chip-green">Active</span>}</td>
                    <td data-label="" className="whitespace-nowrap">{manage(u) && (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {u.activeDevice && <button className="btn-quiet btn-sm" data-tip="Sign out device" onClick={() => act(`/users/${u.id}/force-logout`, { reason: 'Admin action' }, 'Signed out')}><Icon name="logout" className="h-3.5 w-3.5" /></button>}
                        {locked && <button className="btn-quiet btn-sm" onClick={() => act(`/users/${u.id}/unlock`, {}, 'Unlocked')}>Unlock</button>}
                        {me?.role === 'SUPER_ADMIN' && u.totpEnabled && <button className="btn-quiet btn-sm" onClick={() => act(`/users/${u.id}/reset-totp`, { reason: 'Lost authenticator' }, '2-step login reset')}>Reset 2-step</button>}
                        <button className="btn-ghost btn-sm" onClick={() => act(`/users/${u.id}/active`, { active: !u.active }, u.active ? 'Disabled' : 'Enabled')}>{u.active ? 'Disable' : 'Enable'}</button>
                      </div>
                    )}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
      </div>
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => { setCreating(false); setMsg('User created. Share the temporary password in person.'); void reload(); }} />}
    </div>
  );
}

export default function UsersPage() { return <Suspense><Inner /></Suspense>; }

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
    <Modal title="Add user" subtitle="They set up 2-step login on first sign-in" onClose={onClose}>
      <ErrorNote error={err} />
      <div className="flex flex-col gap-4">
        <Field label="Full name"><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        <Field label="Scope (position)"><NodeSelect nodes={nodes ?? []} value={f.scopeNodeId} onChange={(v) => setF({ ...f, scopeNodeId: v })} /></Field>
        {people && <Field label="Link personnel record (optional)"><select className="input" value={f.personnelId} onChange={(e) => setF({ ...f, personnelId: e.target.value })}><option value="">None</option>{people.filter((p) => !p.user).map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.forceNumber})</option>)}</select></Field>}
        <Field label="Temporary password (min 12)"><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.email || !f.fullName || !f.scopeNodeId || f.password.length < 12} onClick={save}>Create user</button></div>
      </div>
    </Modal>
  );
}
