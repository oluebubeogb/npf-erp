'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, NodeSelect, OrgNode, PageHeader, TYPE_LABEL, useApi } from '@/components/ui';
import { api } from '@/lib/api';

const CHILDREN: Record<string, string[]> = {
  FORCE_HQ: ['ZONE', 'SPECIAL_FORMATION'], ZONE: ['STATE_COMMAND', 'FCT_COMMAND'], STATE_COMMAND: ['AREA_COMMAND'], FCT_COMMAND: ['AREA_COMMAND'],
  AREA_COMMAND: ['DIVISION'], DIVISION: ['POST', 'UNIT'], POST: ['UNIT'], UNIT: [], SPECIAL_FORMATION: ['SPECIAL_FORMATION', 'POST', 'UNIT'],
};

export default function HierarchyPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ parentId: '', type: '', name: '', code: '' });
  const [err, setErr] = useState<string | null>(null);
  const nodes = (data ?? []).slice().sort((a, b) => a.path.localeCompare(b.path));
  const parent = nodes.find((n) => n.id === f.parentId);
  const canEdit = me && me.role !== 'AUDITOR' && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'].includes(me.role);
  async function save() {
    setErr(null);
    try { await api('/hierarchy', { method: 'POST', body: f }); setF({ parentId: '', type: '', name: '', code: '' }); void reload(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <div>
      <PageHeader title="Hierarchy" />
      <ErrorNote error={error || err} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <ul className="text-sm">{nodes.map((n) => (
            <li key={n.id} className="py-0.5" style={{ paddingLeft: n.depth * 18 }}>
              <span className="font-medium text-navy">{n.name}</span> <span className="badge bg-soft-50 text-navy">{TYPE_LABEL[n.type]}</span> <span className="font-mono text-xs text-gray-500">{n.code}</span>
            </li>
          ))}</ul>
          <p className="mt-3 text-xs text-gray-500">Labels and structure are samples until confirmed by NPF. Stations (divisions, posts) are added on the Stations page so they get a GPS pin.</p>
        </div>
        {canEdit && (
          <div className="card flex flex-col gap-3">
            <h2 className="h2">Add node</h2>
            <div><label className="label">Under</label><NodeSelect nodes={nodes} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v, type: '' })} /></div>
            <div><label className="label">Type</label><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Select…</option>{(parent ? CHILDREN[parent.type] : []).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
            <div><label className="label">Name</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div><label className="label">Code</label><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></div>
            <button className="btn-primary" disabled={!f.parentId || !f.type || !f.name || !f.code} onClick={save}>Add</button>
          </div>
        )}
      </div>
    </div>
  );
}
