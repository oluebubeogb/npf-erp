'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips } from '@/components/Drill';
import { useAuth } from '@/components/AuthProvider';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Icon } from '@/components/Icon';
import { Card, Empty, ErrorNote, Field, Modal, NodeSelect, Notice, OrgNode, PageHeader, SkeletonRows, TYPE_LABEL, useApi } from '@/components/ui';
import { api } from '@/lib/api';

const CHILDREN: Record<string, string[]> = {
  FORCE_HQ: ['ZONE', 'SPECIAL_FORMATION'], ZONE: ['STATE_COMMAND', 'FCT_COMMAND'], STATE_COMMAND: ['AREA_COMMAND'], FCT_COMMAND: ['AREA_COMMAND'],
  AREA_COMMAND: ['DIVISION'], DIVISION: ['POST', 'UNIT'], POST: ['UNIT'], UNIT: [], SPECIAL_FORMATION: ['SPECIAL_FORMATION', 'POST', 'UNIT'],
};
const ICON: Record<string, string> = { FORCE_HQ: 'layers', ZONE: 'zone', STATE_COMMAND: 'command', FCT_COMMAND: 'command', AREA_COMMAND: 'hierarchy', DIVISION: 'station', POST: 'station', UNIT: 'officers', SPECIAL_FORMATION: 'shield' };

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const highlight = params.get('id');
  const router = useRouter();
  const under = params.get('under') || '';
  const { data, error, reload } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ parentId: '', type: '', name: '', code: '', operationsManagerName: '', operationsManagerPhone: '' });
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<OrgNode | null>(null);
  const nodes = useMemo(() => (data ?? []).slice().sort((a, b) => a.path.localeCompare(b.path)), [data]);
  const kids = useMemo(() => { const m = new Map<string | null, OrgNode[]>(); nodes.forEach((n) => m.set(n.parentId, [...(m.get(n.parentId) ?? []), n])); return m; }, [nodes]);
  const parent = nodes.find((n) => n.id === f.parentId);
  const canEdit = !!me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'].includes(me.role);

  useEffect(() => { if (highlight) setTimeout(() => document.getElementById(`node-${highlight}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300); }, [highlight, data]);

  // search: keep matches and their ancestors
  const visible = useMemo(() => {
    if (!q) return null;
    const keep = new Set<string>();
    const byId = new Map(nodes.map((n) => [n.id, n]));
    nodes.filter((n) => `${n.name} ${n.code} ${TYPE_LABEL[n.type]}`.toLowerCase().includes(q.toLowerCase())).forEach((n) => { let x: OrgNode | undefined = n; while (x) { keep.add(x.id); x = x.parentId ? byId.get(x.parentId) : undefined; } });
    return keep;
  }, [q, nodes]);

  async function save() {
    setErr(null); setMsg(null);
    try { await api('/hierarchy', { method: 'POST', body: { ...f, operationsManagerName: f.operationsManagerName.trim(), operationsManagerPhone: f.operationsManagerPhone.trim() } }); setMsg(`Added ${f.name}.`); setF({ parentId: f.parentId, type: '', name: '', code: '', operationsManagerName: '', operationsManagerPhone: '' }); void reload(); }
    catch (e) { setErr((e as Error).message); }
  }
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const underNode = under ? nodes.find((n) => n.id === under) : undefined;
  const roots = under ? (kids.get(under) ?? []) : nodes.filter((n) => !n.parentId || !nodes.some((p) => p.id === n.parentId));
  const chips: Chip[] = under ? [{ key: 'under', label: `Directly under: ${underNode?.name ?? 'selected command'}`, onRemove: () => { const p = new URLSearchParams(params.toString()); p.delete('under'); router.replace(`/hierarchy${p.toString() ? `?${p}` : ''}`); } }] : [];
  const render = (n: OrgNode): React.ReactNode => {
    if (visible && !visible.has(n.id)) return null;
    const children = kids.get(n.id) ?? [];
    const open = !!visible || !collapsed.has(n.id);
    const on = highlight === n.id;
    return (
      <li key={n.id}>
        <div id={`node-${n.id}`} role="button" tabIndex={0} onClick={() => setSelected(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(n); } }} className={`group flex cursor-pointer items-center gap-2 rounded-xl py-1.5 pl-1 pr-2 transition ${on ? 'bg-amber-100 ring-1 ring-amber-200' : 'hover:bg-gray-50'}`}>
          {children.length ? (
            <button onClick={(e) => { e.stopPropagation(); toggle(n.id); }} aria-label={open ? 'Collapse' : 'Expand'} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-white hover:text-navy"><Icon name={open ? 'chevronDown' : 'chevronRight'} className="h-4 w-4" /></button>
          ) : <span className="w-7 shrink-0" />}
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? 'bg-white text-royal' : 'bg-gray-100 text-gray-400'}`}><Icon name={ICON[n.type] ?? 'hierarchy'} className="h-4 w-4" /></span>
          <span title={`View ${n.name} details`} className={`min-w-0 truncate text-sm font-medium ${on ? 'text-royal' : 'text-navy'}`}>{n.name}</span>
          <span className="chip-gray hidden sm:inline-flex">{TYPE_LABEL[n.type]}</span>
          <span className="ml-auto ref-num hidden text-[11px] text-gray-400 md:inline">{n.code}</span>
          {children.length > 0 && <Drill href={`/hierarchy?under=${n.id}`} onClick={(e) => e.stopPropagation()} title={`View the ${children.length} unit${children.length === 1 ? '' : 's'} directly under ${n.name}`} className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">{children.length}</Drill>}
        </div>
        {open && children.length > 0 && <ul className="ml-3 border-l border-gray-200 pl-1 sm:ml-[18px] sm:pl-2">{children.map(render)}</ul>}
      </li>
    );
  };

  return (
    <div>
      <PageHeader title="Command hierarchy" subtitle={data ? <Drill href="/hierarchy" title="View all formations and units">{nodes.length} formations and units</Drill> : undefined} icon="hierarchy" />
      <div className="grid-cards lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-3 flex items-center gap-3">
            <div className="relative min-w-0 flex-1"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Find a command or unit" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <button className="btn-quiet btn-sm shrink-0" onClick={() => setCollapsed(new Set(collapsed.size ? [] : nodes.filter((n) => (kids.get(n.id) ?? []).length).map((n) => n.id)))}>{collapsed.size ? 'Expand all' : 'Collapse all'}</button>
          </div>
          {chips.length > 0 && <div className="mb-3"><FilterChips chips={chips} onClear={() => chips[0].onRemove()} count={under ? (kids.get(under) ?? []).length : undefined} noun="unit" /></div>}
          <ErrorNote error={error} />
          {!data ? <SkeletonRows /> : !nodes.length || (visible && !visible.size) ? <Empty icon="hierarchy" title="Nothing found" /> : <ul className="flex flex-col gap-0.5">{roots.map(render)}</ul>}
          <p className="mt-4 text-xs text-gray-400">Stations (divisions and posts) are added on the Stations page so each gets a GPS pin.</p>
        </div>
        {canEdit && (
          <Card title="Add formation or unit" icon="plus">
            <div className="flex flex-col gap-4">
              <ErrorNote error={err} />
              {msg && <Notice tone="ok">{msg}</Notice>}
              <div><span className="label">Under</span><NodeSelect nodes={nodes} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v, type: '' })} /></div>
              <div><span className="label">Type</span>{parent ? <ChoiceButtons value={f.type} onChange={(v) => setF({ ...f, type: v })} options={(CHILDREN[parent.type] ?? []).map((t) => ({ value: t, label: TYPE_LABEL[t] }))} /> : <p className="hint">Choose where it goes first.</p>}</div>
              <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Maitama Division" /></Field>
              <Field label="Code"><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
              {f.type && <>
                <Field label="Operations manager name"><input className="input" value={f.operationsManagerName} onChange={(e) => setF({ ...f, operationsManagerName: e.target.value })} placeholder="Optional" /></Field>
                <Field label="Operations manager phone"><input className="input" type="tel" maxLength={40} value={f.operationsManagerPhone} onChange={(e) => setF({ ...f, operationsManagerPhone: e.target.value })} placeholder="Optional" /></Field>
              </>}
              <button className="btn-primary" disabled={!f.parentId || !f.type || !f.name || !f.code} onClick={save}>Add</button>
            </div>
          </Card>
        )}
      </div>
      {selected && <NodeDetailsModal node={selected} parent={nodes.find((n) => n.id === selected.parentId) ?? null} childCount={(kids.get(selected.id) ?? []).length} canEdit={canEdit} onClose={() => setSelected(null)} onDone={() => { setSelected(null); void reload(); }} />}
    </div>
  );
}

function NodeDetailsModal({ node, parent, childCount, canEdit, onClose, onDone }: { node: OrgNode; parent: OrgNode | null; childCount: number; canEdit: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(node.name);
  const [code, setCode] = useState(node.code);
  const [managerName, setManagerName] = useState(node.operationsManagerName ?? '');
  const [managerPhone, setManagerPhone] = useState(node.operationsManagerPhone ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true); setErr(null);
    try { await api(`/hierarchy/${node.id}`, { method: 'PATCH', body: { name, code, operationsManagerName: managerName.trim(), operationsManagerPhone: managerPhone.trim() } }); onDone(); }
    catch (e) { setErr((e as Error).message); setSaving(false); }
  }
  return <Modal title="Formation or unit" subtitle={node.name} onClose={onClose} centered>
    <div className="stack">
      <ErrorNote error={err} />
      <div className="grid gap-3 rounded-xl bg-gray-50 p-3 text-sm sm:grid-cols-2">
        <div><span className="text-xs text-gray-500">Type</span><div className="font-medium text-navy">{TYPE_LABEL[node.type]}</div></div>
        <div><span className="text-xs text-gray-500">Parent</span><div className="font-medium text-navy">{parent?.name ?? 'Top level'}</div></div>
        <div><span className="text-xs text-gray-500">Units directly under</span><div className="font-medium text-navy">{childCount}</div></div>
        <div><span className="text-xs text-gray-500">Status</span><div className="font-medium text-navy">{node.active === false ? 'Inactive' : 'Active'}</div></div>
      </div>
      {canEdit ? <>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Code"><input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></Field>
        <Field label="Operations manager name"><input className="input" value={managerName} onChange={(e) => setManagerName(e.target.value)} placeholder="Not assigned" /></Field>
        <Field label="Operations manager phone"><input className="input" type="tel" maxLength={40} value={managerPhone} onChange={(e) => setManagerPhone(e.target.value)} placeholder="Not assigned" /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Close</button><button className="btn-primary" disabled={saving || !name.trim() || !code.trim()} onClick={() => void save()}>{saving ? 'Saving…' : 'Save changes'}</button></div>
      </> : <>
        <div><span className="label">Code</span><p className="text-sm text-navy">{node.code}</p></div>
        <div><span className="label">Operations manager</span><p className="text-sm text-navy">{node.operationsManagerName || 'Not assigned'}</p></div>
        <div><span className="label">Phone</span>{node.operationsManagerPhone ? <a className="text-sm text-royal" href={`tel:${node.operationsManagerPhone}`}>{node.operationsManagerPhone}</a> : <p className="text-sm text-navy">Not added</p>}</div>
        <button className="btn-ghost self-end" onClick={onClose}>Close</button>
      </>}
    </div>
  </Modal>;
}
export default function HierarchyPage() { return <Suspense><Inner /></Suspense>; }
