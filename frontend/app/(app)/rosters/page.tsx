'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips } from '@/components/Drill';
import { useAuth } from '@/components/AuthProvider';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Icon } from '@/components/Icon';
import { Avatar, Card, Empty, ErrorNote, Field, Modal, NodeSelect, OrgNode, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Shift { id: string; role: string; startsAt: string; endsAt: string; personnel: { id: string; fullName: string; rank: string; forceNumber: string }; orgNode: { id: string; name: string } }
const ROLE: Record<string, string> = { DUTY_DESK: 'Duty desk', RESPONDER: 'Responder', SUPERVISOR: 'Supervisor' };
const t = (s: string) => new Date(s).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });
const day = (s: string) => { const d = new Date(s), n = new Date(); const k = (x: Date) => x.toDateString(); if (k(d) === k(n)) return 'Today'; const tm = new Date(n.getTime() + 86400_000); if (k(d) === k(tm)) return 'Tomorrow'; const y = new Date(n.getTime() - 86400_000); if (k(d) === k(y)) return 'Yesterday'; return d.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' }); };

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const { data, error, reload } = useApi<Shift[]>('/rosters/shifts');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [err, setErr] = useState<string | null>(null);
  const now = Date.now();
  const canEdit = !!me && ['SUPER_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'].includes(me.role);
  const live = (data ?? []).filter((s) => new Date(s.startsAt).getTime() <= now && new Date(s.endsAt).getTime() > now);
  const router = useRouter();
  const onDutyOnly = params.get('view') === 'on_duty';
  const chips: Chip[] = onDutyOnly ? [{ key: 'view', label: 'On duty now', onRemove: () => { const p = new URLSearchParams(params.toString()); p.delete('view'); router.replace(`/rosters${p.toString() ? `?${p}` : ''}`); } }] : [];
  const shown = onDutyOnly ? live : (data ?? []);
  const groups = new Map<string, Shift[]>();
  shown.forEach((s) => { const k = `${day(s.startsAt)}`; groups.set(k, [...(groups.get(k) ?? []), s]); });

  return (
    <div>
      <PageHeader title="Duty rosters" subtitle="Who is on duty, and when" icon="calendar">
        {canEdit && <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />Add shift</button>}
      </PageHeader>
      <div className="stack">
        <ErrorNote error={error || err} />
        <Card title={<span className="flex items-center gap-2">On duty now <Drill href="/rosters?view=on_duty" title={`View the ${live.length} shift${live.length === 1 ? '' : 's'} on duty now`} className="chip-green">{live.length}</Drill></span>} icon="live">
          {!data ? <SkeletonRows rows={2} /> : !live.length ? <div className="alert-warn">No one is on duty in your area — stations are not ready to receive alerts.</div> : (
            <div className="grid-cards sm:grid-cols-2 xl:grid-cols-3">
              {live.map((s) => (
                <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-green-100 bg-green-50/60 p-3">
                  <Avatar name={s.personnel.fullName} />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-navy">{s.personnel.rank} {s.personnel.fullName}</div><div className="truncate text-xs text-gray-500">{s.orgNode.name} · {ROLE[s.role] ?? s.role.toLowerCase()}</div></div>
                  <span className="chip-green shrink-0">until {t(s.endsAt)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <FilterChips chips={chips} onClear={() => chips.forEach((c) => c.onRemove())} count={onDutyOnly ? shown.length : undefined} noun="shift" />
        <Card title={onDutyOnly ? 'Shifts on duty now' : 'Shifts · last 12 h to next 48 h'} icon="calendar">
          {!data ? <SkeletonRows /> : !shown.length ? <Empty icon="calendar" title="No shifts scheduled" /> : (
            <div className="flex flex-col gap-5">
              {[...groups.entries()].map(([d, list]) => (
                <div key={d}>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{d}</div>
                  <div className="flex flex-col divide-y divide-gray-100">
                    {list.map((s) => {
                      const start = new Date(s.startsAt).getTime(), end = new Date(s.endsAt).getTime();
                      const state = end <= now ? 'Ended' : start <= now ? 'On duty' : 'Upcoming';
                      return (
                        <div key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
                          <div className="w-[112px] shrink-0 text-sm tabular-nums text-navy">{t(s.startsAt)} – {t(s.endsAt)}</div>
                          <Avatar name={s.personnel.fullName} className="h-8 w-8 text-[10px]" />
                          <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-navy">{s.personnel.rank} {s.personnel.fullName}</div><div className="truncate text-xs text-gray-500">{s.orgNode.name} · {ROLE[s.role] ?? s.role.toLowerCase()}</div></div>
                          <span className={state === 'On duty' ? 'chip-green' : 'chip-gray'} title={fmtTime(s.startsAt)}>{state}</span>
                          {canEdit && end > now && <button className="btn-quiet btn-sm" onClick={async () => { try { await api(`/rosters/shifts/${s.id}/end`, { method: 'POST' }); void reload(); } catch (e) { setErr((e as Error).message); } }}>End</button>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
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
    <Modal title="Add shift" subtitle="Put an officer on the duty roster" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <ErrorNote error={err} />
        <div><span className="label">Station / unit</span><NodeSelect nodes={nodes ?? []} types={['DIVISION', 'POST', 'UNIT', 'SPECIAL_FORMATION']} value={f.orgNodeId} onChange={(v) => setF({ ...f, orgNodeId: v })} /></div>
        <div><span className="label">Officer</span><Combobox options={(people ?? []).map((p) => ({ value: p.id, label: `${p.rank} ${p.fullName}`, sub: p.orgNode.name }))} value={f.personnelId} onChange={(v) => setF({ ...f, personnelId: v })} placeholder="Search officers…" emptyText="No officer matches" ariaLabel="Officer" /></div>
        <div><span className="label">Role</span><ChoiceButtons value={f.role} onChange={(v) => setF({ ...f, role: v })} options={[{ value: 'DUTY_DESK', label: 'Duty desk' }, { value: 'RESPONDER', label: 'Responder' }, { value: 'SUPERVISOR', label: 'Supervisor' }]} /></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label="Start"><input type="datetime-local" className="input" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field><Field label="End"><input type="datetime-local" className="input" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field></div>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.orgNodeId || !f.personnelId} onClick={save}>Save shift</button></div>
      </div>
    </Modal>
  );
}

export default function RostersPage() { return <Suspense><Inner /></Suspense>; }
