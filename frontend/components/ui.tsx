'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

export const PRIORITY_STYLE: Record<string, string> = {
  P1: 'bg-navy text-yellow', P2: 'bg-yellow text-ink', P3: 'bg-soft text-white', P4: 'bg-gray-200 text-gray-700',
};
export const STATUS_LABEL: Record<string, string> = {
  RECEIVED: 'Received', UNDER_TRIAGE: 'Triage', ROUTED: 'Routed', AWAITING_ACK: 'Awaiting ack', ACKNOWLEDGED: 'Acknowledged',
  ASSIGNED: 'Assigned', EN_ROUTE: 'En route', ON_SCENE: 'On scene', RESOLVED: 'Resolved', CLOSED: 'Closed',
  DUPLICATE: 'Duplicate', CANCELLED: 'Cancelled', FALSE_REPORT: 'False report', UNABLE_TO_RESPOND: 'Unable to respond',
};
export function statusStyle(s: string) {
  if (s === 'AWAITING_ACK' || s === 'RECEIVED' || s === 'UNDER_TRIAGE') return 'bg-yellow text-ink';
  if (s === 'RESOLVED' || s === 'CLOSED') return 'bg-green text-white';
  if (['DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].includes(s)) return 'bg-gray-200 text-gray-700';
  return 'bg-royal text-white';
}

export function Priority({ p }: { p: string }) { return <span className={`badge ${PRIORITY_STYLE[p] || ''}`}>{p}</span>; }
export function Status({ s }: { s: string }) { return <span className={`badge ${statusStyle(s)}`}>{STATUS_LABEL[s] || s}</span>; }

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="alert-warn" role="alert"><strong>Problem:</strong> {error}</div>;
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2"><h1 className="h1 flex-1">{title}</h1>{children}</div>;
}

/** Simple fetch hook with reload. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api<T>(path)); setError(null); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-ink/50 p-4" onClick={onClose}>
      <div className={`card mt-8 w-full ${wide ? 'max-w-4xl' : 'max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center"><h2 className="h2 flex-1">{title}</h2><button className="btn-ghost" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>
  );
}

export interface OrgNode { id: string; type: string; name: string; code: string; parentId: string | null; path: string; depth: number }
export const TYPE_LABEL: Record<string, string> = {
  FORCE_HQ: 'Force HQ', ZONE: 'Zone', STATE_COMMAND: 'State Command', FCT_COMMAND: 'FCT Command', AREA_COMMAND: 'Area Command',
  DIVISION: 'Division', POST: 'Police post', UNIT: 'Unit', SPECIAL_FORMATION: 'Special formation',
};
export function NodeSelect({ nodes, value, onChange, types, placeholder }: { nodes: OrgNode[]; value: string; onChange: (v: string) => void; types?: string[]; placeholder?: string }) {
  const list = nodes.filter((n) => !types || types.includes(n.type)).sort((a, b) => a.path.localeCompare(b.path));
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder || 'Select…'}</option>
      {list.map((n) => <option key={n.id} value={n.id}>{'\u00A0'.repeat(n.depth * 2)}{n.name} ({TYPE_LABEL[n.type]})</option>)}
    </select>
  );
}
