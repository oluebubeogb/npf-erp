'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Card, Empty, ErrorNote, Field, NodeSelect, Notice, OrgNode, PageHeader, SkeletonRows, TYPE_LABEL, useApi } from '@/components/ui';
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
  const { data, error, reload } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ parentId: '', type: '', name: '', code: '' });
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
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
    try { await api('/hierarchy', { method: 'POST', body: f }); setMsg(`Added ${f.name}.`); setF({ parentId: f.parentId, type: '', name: '', code: '' }); void reload(); }
    catch (e) { setErr((e as Error).message); }
  }
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const roots = nodes.filter((n) => !n.parentId || !nodes.some((p) => p.id === n.parentId));
  const render = (n: OrgNode): React.ReactNode => {
    if (visible && !visible.has(n.id)) return null;
    const children = kids.get(n.id) ?? [];
    const open = !!visible || !collapsed.has(n.id);
    const on = highlight === n.id;
    return (
      <li key={n.id}>
        <div id={`node-${n.id}`} className={`group flex items-center gap-2 rounded-xl py-1.5 pl-1 pr-2 transition ${on ? 'bg-amber-100 ring-1 ring-amber-200' : 'hover:bg-gray-50'}`}>
          {children.length ? (
            <button onClick={() => toggle(n.id)} aria-label={open ? 'Collapse' : 'Expand'} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-white hover:text-navy"><Icon name={open ? 'chevronDown' : 'chevronRight'} className="h-4 w-4" /></button>
          ) : <span className="w-7 shrink-0" />}
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? 'bg-white text-royal' : 'bg-gray-100 text-gray-400'}`}><Icon name={ICON[n.type] ?? 'hierarchy'} className="h-4 w-4" /></span>
          <span className={`truncate text-sm font-medium ${on ? 'text-royal' : 'text-navy'}`}>{n.name}</span>
          <span className="chip-gray hidden sm:inline-flex">{TYPE_LABEL[n.type]}</span>
          <span className="ml-auto hidden font-mono text-[11px] text-gray-400 md:inline">{n.code}</span>
          {children.length > 0 && <span className="text-[11px] text-gray-400">{children.length}</span>}
        </div>
        {open && children.length > 0 && <ul className="ml-[18px] border-l border-gray-200 pl-2">{children.map(render)}</ul>}
      </li>
    );
  };

  return (
    <div>
      <PageHeader title="Command hierarchy" subtitle={data ? `${nodes.length} formations and units` : undefined} icon="hierarchy" />
      <div className="grid-cards lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-3 flex items-center gap-3">
            <div className="relative flex-1"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Find a command or unit" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <button className="btn-quiet btn-sm" onClick={() => setCollapsed(new Set(collapsed.size ? [] : nodes.filter((n) => (kids.get(n.id) ?? []).length).map((n) => n.id)))}>{collapsed.size ? 'Expand all' : 'Collapse all'}</button>
          </div>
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
              <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Select…</option>{(parent ? CHILDREN[parent.type] : []).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></Field>
              <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Maitama Division" /></Field>
              <Field label="Code"><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
              <button className="btn-primary" disabled={!f.parentId || !f.type || !f.name || !f.code} onClick={save}>Add</button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
export default function HierarchyPage() { return <Suspense><Inner /></Suspense>; }
