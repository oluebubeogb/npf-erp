'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, Modal, NodeSelect, OrgNode, PageHeader, useApi } from '@/components/ui';
import { api } from '@/lib/api';

interface Person { id: string; forceNumber: string; fullName: string; rank: string; orgNode: { id: string; name: string; type: string }; user: { email: string; role: string } | null; hasNextOfKin: boolean; onDuty: boolean; status: string; postingRef: string | null }
const RANKS = ['Constable', 'Corporal', 'Sergeant', 'Inspector', 'ASP', 'DSP', 'SP', 'CSP', 'ACP', 'DCP', 'CP'];

export default function PersonnelPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Person[]>('/personnel');
  const [creating, setCreating] = useState(false);
  const [nok, setNok] = useState<{ person: Person; list?: Array<{ name: string; relationship: string; phone: string }> } | null>(null);
  const [q, setQ] = useState('');
  const canEdit = me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD'].includes(me.role);
  const canNok = me && !['AUDITOR', 'DISPATCHER', 'OFFICER'].includes(me.role);
  const rows = (data ?? []).filter((p) => !q || `${p.fullName} ${p.forceNumber} ${p.orgNode.name}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Personnel">
        <input className="input w-56" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        {canEdit && <button className="btn-primary" onClick={() => setCreating(true)}>Add officer</button>}
      </PageHeader>
      <ErrorNote error={error} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Force no.</th><th>Name</th><th>Rank</th><th>Posted to</th><th>Duty</th><th>Account</th><th>Next of kin</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}>
              <td className="font-mono text-xs">{p.forceNumber}</td><td className="font-medium text-navy">{p.fullName}</td><td>{p.rank}</td><td>{p.orgNode.name}</td>
              <td>{p.onDuty ? <span className="badge bg-green text-white">On duty</span> : <span className="badge bg-gray-100 text-gray-500">Off</span>}</td>
              <td className="text-xs">{p.user ? `${p.user.email}` : '—'}</td>
              <td>{p.hasNextOfKin ? (canNok ? <button className="btn-ghost" onClick={() => setNok({ person: p })}>View (logged)</button> : 'On file') : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {creating && <CreatePerson onClose={() => setCreating(false)} onDone={() => { setCreating(false); void reload(); }} />}
      {nok && <NokViewer person={nok.person} onClose={() => setNok(null)} />}
    </div>
  );
}

function NokViewer({ person, onClose }: { person: Person; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [list, setList] = useState<Array<{ name: string; relationship: string; phone: string }> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title={`Next of kin — ${person.fullName}`} onClose={onClose}>
      <ErrorNote error={err} />
      {!list ? (<>
        <p className="mb-2 text-sm text-gray-600">Welfare contacts are encrypted. Viewing is recorded in the audit log.</p>
        <input className="input mb-2" placeholder="Reason for access" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn-primary" disabled={reason.length < 5} onClick={async () => { try { setList((await api<{ nextOfKin: typeof list }>(`/personnel/${person.id}/next-of-kin/view`, { method: 'POST', body: { reason } })).nextOfKin ?? []); } catch (e) { setErr((e as Error).message); } }}>Show contacts</button>
      </>) : (
        <table className="table"><thead><tr><th>Name</th><th>Relationship</th><th>Phone</th></tr></thead><tbody>{list.map((n, i) => <tr key={i}><td>{n.name}</td><td>{n.relationship}</td><td>{n.phone}</td></tr>)}</tbody></table>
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
    <Modal title="Add officer" onClose={onClose}>
      <ErrorNote error={err} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Force number</label><input className="input" value={f.forceNumber} onChange={(e) => setF({ ...f, forceNumber: e.target.value })} /></div>
        <div><label className="label">Rank</label><select className="input" value={f.rank} onChange={(e) => setF({ ...f, rank: e.target.value })}>{RANKS.map((r) => <option key={r}>{r}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label">Full name</label><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="label">Posted to</label><NodeSelect nodes={nodes ?? []} types={['DIVISION', 'POST', 'UNIT', 'SPECIAL_FORMATION']} value={f.orgNodeId} onChange={(v) => setF({ ...f, orgNodeId: v })} /></div>
        <div><label className="label">Posting order ref</label><input className="input" value={f.postingRef} onChange={(e) => setF({ ...f, postingRef: e.target.value })} /></div>
        <div><label className="label">Operational phone</label><input className="input" value={f.operationalPhone} onChange={(e) => setF({ ...f, operationalPhone: e.target.value })} /></div>
        <div className="sm:col-span-2 mt-2 text-xs font-semibold uppercase text-gray-600">Next of kin (encrypted)</div>
        <input className="input" placeholder="Name" value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
        <input className="input" placeholder="Relationship" value={k.relationship} onChange={(e) => setK({ ...k, relationship: e.target.value })} />
        <input className="input sm:col-span-2" placeholder="Phone" value={k.phone} onChange={(e) => setK({ ...k, phone: e.target.value })} />
      </div>
      <button className="btn-primary mt-3" disabled={!f.forceNumber || !f.fullName || !f.orgNodeId} onClick={save}>Save</button>
    </Modal>
  );
}
