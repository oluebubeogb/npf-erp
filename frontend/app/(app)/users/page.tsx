'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips } from '@/components/Drill';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Empty, ErrorNote, Field, Modal, NodeSelect, Notice, OrgNode, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtAgo, Role, ROLE_LABEL } from '@/lib/api';

interface U { id: string; email: string; fullName: string; role: Role; totpEnabled: boolean; totpResetPending?: boolean; canReset2fa?: boolean; active: boolean; lockedUntil: string | null; lastLoginAt: string | null; scopeNode: { name: string }; activeDevice: { deviceLabel: string | null; lastSeenAt: string } | null }
const RANK: Record<Role, number> = { SUPER_ADMIN: 0, ZONE_ADMIN: 1, AUDITOR: 1, COMMAND_ADMIN: 2, AREA_ADMIN: 3, DPO: 4, UNIT_HEAD: 5, DISPATCHER: 5, OFFICER: 6 };

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const { data, error, reload } = useApi<U[]>('/users');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<U | null>(null);
  const manage = (u: U) => !!me && me.role !== 'AUDITOR' && u.id !== me.id && (me.role === 'SUPER_ADMIN' || RANK[u.role] > RANK[me.role]);
  async function act(path: string, body: unknown, ok: string) {
    setErr(null); setMsg(null);
    try { await api(path, { method: 'POST', body }); setMsg(ok); void reload(); } catch (e) { setErr((e as Error).message); }
  }
  const router = useRouter();
  const twofa = params.get('twofa') || '';
  const statusParam = params.get('status') || '';
  const setParams = (patch: Record<string, string | null>) => { const p = new URLSearchParams(params.toString()); Object.entries(patch).forEach(([k, v]) => { if (v) p.set(k, v); else p.delete(k); }); router.replace(`/users${p.toString() ? `?${p}` : ''}`); };
  const rows = (data ?? []).filter((u) => (!q || `${u.fullName} ${u.email} ${ROLE_LABEL[u.role]} ${u.scopeNode.name}`.toLowerCase().includes(q.toLowerCase()))
    && (!twofa || (twofa === 'on' ? u.totpEnabled : !u.totpEnabled)) && (!statusParam || (statusParam === 'disabled' ? !u.active : u.active)));
  const chips: Chip[] = [];
  if (twofa) chips.push({ key: 'twofa', label: twofa === 'on' ? 'With 2-step login' : 'Without 2-step login', onRemove: () => setParams({ twofa: null }) });
  if (statusParam) chips.push({ key: 'status', label: statusParam === 'disabled' ? 'Disabled accounts' : 'Active accounts', onRemove: () => setParams({ status: null }) });
  return (
    <div>
      <PageHeader title="Users" subtitle={data ? <><Drill href="/users" title="View all accounts">{data.length} accounts</Drill> · <Drill href="/users?twofa=on" title="View accounts with 2-step login">{data.filter((u) => u.totpEnabled).length} with 2-step login</Drill></> : undefined} icon="usercog">
        {me && me.role !== 'AUDITOR' && me.role !== 'UNIT_HEAD' && <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />Add user</button>}
      </PageHeader>
      <div className="stack">
        <div className="relative sm:w-80"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Name, email, role or scope" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <FilterChips chips={chips} onClear={() => setParams({ twofa: null, status: null })} count={data ? rows.length : undefined} noun="account" />
        <ErrorNote error={error || err} />
        {msg && <Notice tone="ok">{msg}</Notice>}
        <div className="card rtable-wrap">
          {!data ? <SkeletonRows /> : !rows.length ? <Empty icon="usercog" title="No users found" /> : (
            <div className="md:-mx-5 md:overflow-x-auto md:px-5"><table className="table rtable">
              <thead><tr><th>User</th><th><span className="xl:hidden">Role and scope</span><span className="hidden xl:inline">Role</span></th><th className="md:max-xl:hidden xl:min-w-[150px]">Scope</th><th className="whitespace-nowrap">2-step</th><th className="md:max-xl:hidden">Device</th><th>Status</th><th /></tr></thead>
              <tbody>{rows.map((u) => {
                const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                return (
                  <tr key={u.id}>
                    <td data-label="User"><div className="flex items-center gap-3"><Avatar name={u.fullName} /><div className="min-w-0"><div className="font-medium text-navy">{u.fullName}</div><div className="truncate text-xs text-gray-500">{u.email}</div>{u.activeDevice && <div className="hidden truncate text-[11px] text-gray-400 md:max-xl:block">{u.activeDevice.deviceLabel ?? 'Device'} · {fmtAgo(u.activeDevice.lastSeenAt)}</div>}</div></div></td>
                    <td data-label="Role"><span className="chip-blue">{ROLE_LABEL[u.role]}</span><div className="mt-1 hidden text-xs text-gray-600 md:max-xl:block">{u.scopeNode.name}</div></td>
                    <td data-label="Scope" className="md:max-xl:hidden">{u.scopeNode.name}</td>
                    <td data-label="2-step">{u.totpEnabled ? <span className="chip-green"><Icon name="shield" className="h-3 w-3" />On</span> : u.totpResetPending ? <span className="chip-amber">Reset pending</span> : <span className="chip-gray">Off</span>}</td>
                    <td data-label="Device" className="text-xs md:max-xl:hidden">{u.activeDevice ? `${u.activeDevice.deviceLabel ?? 'Device'} · ${fmtAgo(u.activeDevice.lastSeenAt)}` : <span className="text-gray-400">Signed out</span>}</td>
                    <td data-label="Status">{!u.active ? <span className="chip-gray">Disabled</span> : locked ? <span className="chip-amber">Locked</span> : <span className="chip-green">Active</span>}</td>
                    <td data-label="" className="whitespace-nowrap">{manage(u) && (
                      <div className="flex flex-wrap justify-end gap-1.5 md:flex-nowrap">
                        {u.activeDevice && <button className="btn-quiet btn-sm" data-tip="Sign out device" onClick={() => act(`/users/${u.id}/force-logout`, { reason: 'Admin action' }, 'Signed out')}><Icon name="logout" className="h-3.5 w-3.5" /></button>}
                        {locked && <button className="btn-quiet btn-sm" onClick={() => act(`/users/${u.id}/unlock`, {}, 'Unlocked')}>Unlock</button>}
                        {u.canReset2fa && (u.totpEnabled || u.totpResetPending) && <button className="btn-quiet btn-sm" onClick={() => setResetFor(u)}>Reset 2FA</button>}
                        <button className="btn-ghost btn-sm shrink-0" onClick={() => act(`/users/${u.id}/active`, { active: !u.active }, u.active ? 'Disabled' : 'Enabled')}>{u.active ? 'Disable' : 'Enable'}</button>
                      </div>
                    )}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </div>
      </div>
      {resetFor && <Reset2fa user={resetFor} onClose={() => setResetFor(null)} onDone={() => { setMsg(`2-step login reset for ${resetFor.fullName}. They set it up again at next sign-in.`); setResetFor(null); void reload(); }} />}
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => { setCreating(false); setMsg('User created. Share the temporary password in person.'); void reload(); }} />}
    </div>
  );
}

function Reset2fa({ user, onClose, onDone }: { user: U; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('Lost authenticator');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr(null);
    try { await api(`/users/${user.id}/2fa/reset`, { method: 'POST', body: { reason: reason.trim(), password: pw } }); onDone(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Reset 2FA" subtitle={`${user.fullName} · ${user.email}`} onClose={onClose}>
      <ErrorNote error={err} />
      <p className="mb-4 text-sm text-gray-600">This signs them out, removes their authenticator and recovery codes, and makes them set up again at next sign-in. It is recorded in the audit log.</p>
      <div className="flex flex-col gap-4">
        <Field label="Reason"><input className="input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
        <Field label="Your password"><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && reason.trim().length >= 3 && pw) void go(); }} autoFocus /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || reason.trim().length < 3 || !pw} onClick={go}>Reset 2FA</button></div>
      </div>
    </Modal>
  );
}

export default function UsersPage() { return <Suspense><Inner /></Suspense>; }

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { me } = useAuth();
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const { data: people } = useApi<Array<{ id: string; fullName: string; forceNumber: string; rank?: string; user: unknown; orgNode?: { name: string } }>>(me?.role === 'SUPER_ADMIN' ? null : '/personnel');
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
        <div><span className="label">Role</span><Combobox options={roles.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} value={f.role} onChange={(v) => v && setF({ ...f, role: v as Role })} clearable={false} ariaLabel="Role" /></div>
        <Field label="Scope (position)"><NodeSelect nodes={nodes ?? []} value={f.scopeNodeId} onChange={(v) => setF({ ...f, scopeNodeId: v })} /></Field>
        {people && <div><span className="label">Link personnel record (optional)</span><Combobox options={people.filter((p) => !p.user).map((p) => ({ value: p.id, label: p.fullName, sub: [p.rank, p.forceNumber, p.orgNode?.name].filter(Boolean).join(' · ') }))} value={f.personnelId} onChange={(v) => setF({ ...f, personnelId: v })} placeholder="None" emptyText="No officer without an account matches" ariaLabel="Link personnel record" /></div>}
        <Field label="Temporary password (min 12)"><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.email || !f.fullName || !f.scopeNodeId || f.password.length < 12} onClick={save}>Create user</button></div>
      </div>
    </Modal>
  );
}
