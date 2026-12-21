'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Icon } from './Icon';
import { Combobox } from './Combobox';

export const PRIORITY_STYLE: Record<string, string> = { P1: 'chip-navy', P2: 'chip-amber', P3: 'chip-blue', P4: 'chip-gray' };
export const PRIORITY_LABEL: Record<string, string> = { P1: 'P1 · Life at risk', P2: 'P2 · Urgent', P3: 'P3 · Standard', P4: 'P4 · Routine' };
export const STATUS_LABEL: Record<string, string> = {
  RECEIVED: 'Received', UNDER_TRIAGE: 'Triage', ROUTED: 'Routed', AWAITING_ACK: 'Awaiting ack', ACKNOWLEDGED: 'Acknowledged',
  ASSIGNED: 'Assigned', EN_ROUTE: 'En route', ON_SCENE: 'On scene', RESOLVED: 'Resolved', CLOSED: 'Closed',
  DUPLICATE: 'Duplicate', CANCELLED: 'Cancelled', FALSE_REPORT: 'False report', UNABLE_TO_RESPOND: 'Unable to respond',
};
export function statusStyle(s: string) {
  if (s === 'AWAITING_ACK' || s === 'RECEIVED' || s === 'UNDER_TRIAGE') return 'chip-amber';
  if (s === 'RESOLVED' || s === 'CLOSED') return 'chip-green';
  if (['DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].includes(s)) return 'chip-gray';
  return 'chip-blue';
}

export function Priority({ p }: { p: string }) { return <span className={PRIORITY_STYLE[p] || 'chip-gray'} title={PRIORITY_LABEL[p]}>{p}</span>; }
export function Status({ s }: { s: string }) {
  return <span className={statusStyle(s)}>{s === 'AWAITING_ACK' && <span className="h-1.5 w-1.5 animate-live-dot rounded-full bg-current" />}{STATUS_LABEL[s] || s}</span>;
}

export function ErrorNote({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return <div className="alert-warn animate-fade-in" role="alert"><Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /><span>{error}</span></div>;
}
export function Notice({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'ok' }) {
  return <div className={`notice animate-fade-in ${tone === 'ok' ? 'border-green-100 bg-green-50 text-green-700' : ''}`}><Icon name={tone === 'ok' ? 'check' : 'info'} className="mt-0.5 h-4 w-4 shrink-0" /><span>{children}</span></div>;
}

export function PageHeader({ title, subtitle, icon, children }: { title: string; subtitle?: React.ReactNode; icon?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center animate-fade-up">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {icon && <span className="icon-tile icon-tile-active hidden h-11 w-11 sm:grid"><Icon name={icon} className="h-5 w-5" /></span>}
        <div className="min-w-0">
          <h1 className="h1 truncate">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, icon, actions, children, className = '', pad = true }: { title?: React.ReactNode; icon?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card animate-fade-up ${pad ? '' : '!p-0'} ${className}`}>
      {(title || actions) && (
        <div className={`mb-4 flex items-center gap-3 ${pad ? '' : 'px-5 pt-5'}`}>
          {icon && <span className="icon-tile h-8 w-8"><Icon name={icon} className="h-4 w-4" /></span>}
          <h2 className="card-title flex-1">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** `compact`: on phones the tile stacks (icon above, label may wrap) so four fit in a 2×2 grid. */
export function Stat({ label, value, icon, tone, hint, href, compact }: { label: string; value: React.ReactNode; icon: string; tone?: 'alert' | 'ok' | 'blue'; hint?: string; href?: string; compact?: boolean }) {
  const tile = tone === 'alert' ? 'bg-navy text-yellow' : tone === 'ok' ? 'bg-green-50 text-green' : tone === 'blue' ? 'bg-royal-50 text-royal' : 'bg-gray-100 text-gray-500';
  const cls = `card card-hover flex ${compact ? 'flex-col items-start gap-2 !p-3 sm:flex-row sm:items-center sm:gap-4 sm:!p-4' : 'items-center gap-4 !p-4'} ${tone === 'alert' ? 'ring-1 ring-amber-200' : ''}`;
  const body = (<>
      <span className={`grid shrink-0 place-items-center rounded-xl ${compact ? 'h-8 w-8 sm:h-11 sm:w-11' : 'h-11 w-11'} ${tile}`}><Icon name={icon} className={compact ? 'h-4 w-4 sm:h-5 sm:w-5' : 'h-5 w-5'} /></span>
      <div className="min-w-0">
        <div className={`text-xs font-medium text-gray-500 ${compact ? 'leading-snug sm:truncate' : 'truncate'}`}>{label}</div>
        <div className="text-2xl font-semibold tabular-nums tracking-tight text-navy">{value}</div>
        {hint && <div className="truncate text-[11px] text-gray-400">{hint}</div>}
      </div>
      {href && <Icon name="chevronRight" className={`${compact ? 'hidden sm:block' : ''} ml-auto h-4 w-4 shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-royal`} />}
    </>);
  if (href) return <Link href={href} className={`group ${cls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal focus-visible:ring-offset-2`} aria-label={`${label}: view records`}>{body}</Link>;
  return <div className={cls}>{body}</div>;
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) { return <div className={`skeleton ${className}`} />; }
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return <div className="flex flex-col gap-3">{Array.from({ length: rows }).map((_, i) => <div key={i} className="flex items-center gap-3"><Skeleton className="h-9 w-9 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/3" /><Skeleton className="h-3 w-2/3" /></div></div>)}</div>;
}

export function Empty({ icon = 'check', title, children }: { icon?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center animate-fade-in">
      <span className="icon-tile h-12 w-12"><Icon name={icon} className="h-5 w-5" /></span>
      <div className="text-sm font-semibold text-navy">{title}</div>
      {children && <div className="max-w-sm text-sm text-gray-500">{children}</div>}
    </div>
  );
}

/** Simple fetch hook with reload. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const load = useCallback(async () => {
    if (!path) { setLoading(false); return; }
    setLoading(true);
    try { setData(await api<T>(path)); setError(null); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Centered dialog on desktop, bottom sheet on phones. Escape closes. */
export function Modal({ title, subtitle, onClose, children, wide, centered = false }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean; centered?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className={`fixed inset-0 z-[1000] flex items-end justify-center bg-navy-900/40 backdrop-blur-[2px] animate-fade-in ${centered ? 'sm:items-center' : 'sm:items-start sm:overflow-y-auto'} sm:p-6`} onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`thin-scroll max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-pop animate-slide-up sm:max-h-none sm:rounded-2xl sm:p-6 sm:animate-scale-in ${centered ? '' : 'sm:mt-10'} ${wide ? 'sm:max-w-5xl' : 'sm:max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 sm:hidden" />
        <div className="mb-5 flex items-start gap-3">
          <div className="min-w-0 flex-1"><h2 className="text-lg font-semibold text-navy">{title}</h2>{subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}</div>
          <button className="icon-btn -mr-2 -mt-1" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="label">{label}</span>{children}{hint && <span className="hint block">{hint}</span>}</label>;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-xl bg-gray-100 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`min-h-[32px] rounded-lg px-3 text-sm font-medium transition ${value === o.value ? 'bg-white text-royal shadow-sm' : 'text-gray-500 hover:text-navy'}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-gray-600">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 rounded-full transition ${checked ? 'bg-royal' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      {label}
    </label>
  );
}

export interface OrgNode { id: string; type: string; name: string; code: string; parentId: string | null; path: string; depth: number; active?: boolean; operationsManagerName?: string | null; operationsManagerPhone?: string | null }
export const TYPE_LABEL: Record<string, string> = {
  FORCE_HQ: 'Force HQ', ZONE: 'Zone', STATE_COMMAND: 'State Command', FCT_COMMAND: 'FCT Command', AREA_COMMAND: 'Area Command',
  DIVISION: 'Division', POST: 'Police post', UNIT: 'Unit', SPECIAL_FORMATION: 'Special formation',
};
export function NodeSelect({ nodes, value, onChange, types, placeholder }: { nodes: OrgNode[]; value: string; onChange: (v: string) => void; types?: string[]; placeholder?: string }) {
  const options = nodes.filter((n) => !types || types.includes(n.type)).sort((a, b) => a.path.localeCompare(b.path))
    .map((n) => ({ value: n.id, label: n.name, sub: [TYPE_LABEL[n.type], n.code].filter(Boolean).join(' · ') }));
  return <Combobox options={options} value={value} onChange={onChange} placeholder={placeholder || 'Select…'} emptyText="No command or unit matches" limit={40} />;
}

export function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
export function Avatar({ name, className = 'h-9 w-9 text-xs' }: { name: string; className?: string }) {
  return <span className={`grid shrink-0 place-items-center rounded-full bg-royal-50 font-semibold text-royal ${className}`}>{initials(name)}</span>;
}
