'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips, qs } from '@/components/Drill';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Empty, ErrorNote, Field, Modal, NodeSelect, OrgNode, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api } from '@/lib/api';

interface Person { id: string; forceNumber: string; fullName: string; rank: string; orgNode: { id: string; name: string; type: string }; user: { email: string; role: string } | null; hasNextOfKin: boolean; onDuty: boolean; status: string; postingRef: string | null }
const RANKS = ['Constable', 'Corporal', 'Sergeant', 'Inspector', 'ASP', 'DSP', 'SP', 'CSP', 'ACP', 'DCP', 'CP'];

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const { data, error, reload } = useApi<Person[]>('/personnel');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [nok, setNok] = useState<{ person: Person } | null>(null);
  const [q, setQ] = useState(params.get('q') ?? '');
  const router = useRouter();
  const nodes = useApi<OrgNode[]>('/hierarchy');
  const stations = useApi<Array<{ id: string; name: string; orgNodeId: string }>>('/stations');
  const duty = params.get('status') === 'on_duty';
  const nodeParam = params.get('node') || '';
  const stationParam = params.get('station') || '';
  const setParams = (patch: Record<string, string | null>) => { const p = new URLSearchParams(params.toString()); Object.entries(patch).forEach(([k, v]) => { if (v) p.set(k, v); else p.delete(k); }); router.replace(`/personnel${p.toString() ? `?${p}` : ''}`); };
  const stationNode = stationParam ? stations.data?.find((x) => x.id === stationParam)?.orgNodeId : undefined;
  const areaId = nodeParam || stationNode || '';
  const areaPath = areaId ? nodes.data?.find((n) => n.id === areaId)?.path : undefined;
  const inArea = (p: Person) => { if (!areaId) return true; const np = nodes.data?.find((n) => n.id === p.orgNode.id)?.path; return !!areaPath && !!np && np.startsWith(areaPath); };
  const canEdit = me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'].includes(me.role);
  const canNok = me && !['AUDITOR', 'DISPATCHER', 'OFFICER'].includes(me.role);
  const scoped = (data ?? []).filter(inArea);
  const rows = scoped.filter((p) => (!duty || p.onDuty) && (!q || `${p.fullName} ${p.forceNumber} ${p.rank} ${p.orgNode.name}`.toLowerCase().includes(q.toLowerCase())));
  const on = scoped.filter((p) => p.onDuty).length;
  const areaName = stationParam ? stations.data?.find((x) => x.id === stationParam)?.name : nodes.data?.find((n) => n.id === nodeParam)?.name;
  const chips: Chip[] = [];
  if (duty) chips.push({ key: 'duty', label: 'On duty now', onRemove: () => setParams({ status: null }) });
  if (areaId || stationParam) chips.push({ key: 'area', label: `${stationParam ? 'Station' : 'Area'}: ${areaName ?? 'selected'}`, onRemove: () => setParams({ node: null, station: null }) });

  return (
    <div>
      <PageHeader title="Officers" subtitle={data ? <><Drill href={`/personnel${qs({ node: nodeParam, station: stationParam })}`} title="View all officers">{scoped.length} officers</Drill> · <Drill href={`/personnel${qs({ status: 'on_duty', node: nodeParam, station: stationParam })}`} title="View officers on duty now">{on} on duty now</Drill></> : undefined} icon="officers">
        {canEdit && <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />Add officer</button>}
      </PageHeader>
      <div className="stack">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative sm:w-80"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Name, force number, rank or station" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <button onClick={() => setParams({ status: duty ? null : 'on_duty' })} className={`btn-sm btn self-start ${duty ? 'bg-amber-100 text-royal' : 'bg-white text-gray-500 ring-1 ring-gray-200'}`}><span className="h-2 w-2 rounded-full bg-green" />On duty only</button>
        </div>
        <FilterChips chips={chips} onClear={() => setParams({ status: null, node: null, station: null })} count={data ? rows.length : undefined} noun="officer" />
        <ErrorNote error={error} />
        <div className="card rtable-wrap">
          {!data ? <SkeletonRows /> : !rows.length ? <Empty icon="officers" title="No officers found" /> : (
            <table className="table rtable">
              <thead><tr><th>Officer</th><th>Force no.</th><th>Posted to</th><th>Duty</th><th>Account</th><th>Next of kin</th></tr></thead>
              <tbody>{rows.map((p) => (
                <tr key={p.id}>
                  <td data-label="Officer"><div className="flex items-center gap-3"><Avatar name={p.fullName} /><div><div className="font-medium text-navy">{p.fullName}</div><div className="text-xs text-gray-500">{p.rank}</div></div></div></td>
                  <td data-label="Force no." className="font-mono text-xs">{p.forceNumber}</td>
                  <td data-label="Posted to">{p.orgNode.name}</td>
                  <td data-label="Duty">{p.onDuty ? <span className="chip-green"><span className="h-1.5 w-1.5 rounded-full bg-green" />On duty</span> : <span className="chip-gray">Off</span>}</td>
                  <td data-label="Account" className="text-xs">{p.user ? p.user.email : <span className="text-gray-400">No login</span>}</td>
                  <td data-label="Next of kin">{p.hasNextOfKin ? (canNok ? <button className="btn-quiet btn-sm" onClick={() => setNok({ person: p })}><Icon name="lock" className="h-3.5 w-3.5" />View</button> : <span className="chip-gray">On file</span>) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </div>
      {creating && <CreatePerson onClose={() => setCreating(false)} onDone={() => { setCreating(false); void reload(); }} />}
      {nok && <NokViewer person={nok.person} onClose={() => setNok(null)} />}
    </div>
  );
}

export default function PersonnelPage() { return <Suspense><Inner /></Suspense>; }

function NokViewer({ person, onClose }: { person: Person; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [list, setList] = useState<Array<{ name: string; relationship: string; phone: string }> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title={`Next of kin — ${person.fullName}`} onClose={onClose}>
      <ErrorNote error={err} />
      {!list ? (<>
        <div className="notice mb-3">Welfare contacts are encrypted. Viewing is recorded in the audit log.</div>
        <input className="input mb-3" placeholder="Reason for access" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn-primary" disabled={reason.length < 5} onClick={async () => { try { setList((await api<{ nextOfKin: typeof list }>(`/personnel/${person.id}/next-of-kin/view`, { method: 'POST', body: { reason } })).nextOfKin ?? []); } catch (e) { setErr((e as Error).message); } }}>Show contacts</button>
      </>) : (
        <div className="flex flex-col gap-2">{list.map((n, i) => <div key={i} className="flex items-center gap-3 rounded-xl bg-gray-50 p-3"><Avatar name={n.name} /><div className="flex-1"><div className="font-medium text-navy">{n.name}</div><div className="text-xs text-gray-500">{n.relationship}</div></div><a className="btn-ghost btn-sm" href={`tel:${n.phone}`}><Icon name="phone" className="h-3.5 w-3.5" />{n.phone}</a></div>)}</div>
      )}
    </Modal>
  );
}

function CreatePerson({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ forceNumber: '', fullName: '', rank: 'Constable', orgNodeId: '', postingRef: '', operationalPhone: '' });
  const [k, setK] = useState({ name: '', relationship: '', phone: '' });
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setErr(null);
    try {
      await api('/personnel', { method: 'POST', body: { ...f, postingRef: f.postingRef || undefined, operationalPhone: f.operationalPhone || undefined, nextOfKin: k.name ? [k] : undefined } });
      onDone();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Add officer" subtitle="Personnel record for this posting" onClose={onClose}>
      <ErrorNote error={err} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Force number"><input className="input" value={f.forceNumber} onChange={(e) => setF({ ...f, forceNumber: e.target.value })} /></Field>
        <div><span className="label">Rank</span><Combobox options={RANKS.map((r) => ({ value: r, label: r }))} value={f.rank} onChange={(v) => setF({ ...f, rank: v || 'Constable' })} clearable={false} ariaLabel="Rank" /></div>
        <Field label="Full name" className="sm:col-span-2"><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Posted to" className="sm:col-span-2"><NodeSelect nodes={nodes ?? []} types={['DIVISION', 'POST', 'UNIT', 'SPECIAL_FORMATION']} value={f.orgNodeId} onChange={(v) => setF({ ...f, orgNodeId: v })} /></Field>
        <Field label="Posting order ref"><input className="input" value={f.postingRef} onChange={(e) => setF({ ...f, postingRef: e.target.value })} /></Field>
        <Field label="Operational phone"><input className="input" value={f.operationalPhone} onChange={(e) => setF({ ...f, operationalPhone: e.target.value })} /></Field>
        <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-navy sm:col-span-2"><Icon name="lock" className="h-4 w-4 text-gray-400" />Next of kin <span className="font-normal text-gray-400">· encrypted</span></div>
        <input className="input" placeholder="Full name" value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
        <input className="input" placeholder="Relationship" value={k.relationship} onChange={(e) => setK({ ...k, relationship: e.target.value })} />
        <input className="input sm:col-span-2" placeholder="Phone" value={k.phone} onChange={(e) => setK({ ...k, phone: e.target.value })} />
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.forceNumber || !f.fullName || !f.orgNodeId} onClick={save}>Save officer</button></div>
    </Modal>
  );
}
