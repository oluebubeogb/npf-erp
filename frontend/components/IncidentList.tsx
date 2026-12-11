'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Avatar, Empty, Priority, Skeleton, Status } from './ui';
import { fmtAgo, fmtTime } from '@/lib/api';

export interface RowIncident {
  id: string; ref: string; category: string; priority: string; status: string; address: string | null; createdAt: string;
  escalationLevel: number; ownerStation: { id: string; name: string } | null;
  assignments: Array<{ id: string; status: string; personnel: { id: string; fullName: string; rank: string } }>;
}

const PAGE = 50;

function officers(i: RowIncident) {
  const seen = new Set<string>();
  const out: Array<{ id: string; fullName: string; rank: string }> = [];
  i.assignments.forEach((a) => { if (a.status !== 'DECLINED' && !seen.has(a.personnel.id)) { seen.add(a.personnel.id); out.push(a.personnel); } });
  return out;
}

/**
 * Sleek incident rows (replaces the card board). Sticky column header, pages of 50, whole-row click and
 * keyboard navigation (↑ ↓ Enter, j/k) to open the detail drawer. Compact two-line rows on phones.
 */
export function IncidentList({ items, loading, onOpen, selectedId, resetKey }: { items: RowIncident[]; loading: boolean; onOpen: (id: string) => void; selectedId?: string | null; resetKey: string }) {
  const [page, setPage] = useState(0);
  const [focus, setFocus] = useState(-1);
  const body = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  useEffect(() => { setPage(0); setFocus(-1); }, [resetKey]);
  useEffect(() => { if (page >= pages) setPage(pages - 1); }, [page, pages]);
  const rows = useMemo(() => items.slice(page * PAGE, page * PAGE + PAGE), [items, page]);

  useEffect(() => {
    if (focus < 0) return;
    const el = body.current?.querySelector<HTMLElement>(`[data-row="${focus}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  }, [focus, page]);

  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); setFocus(Math.min(rows.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); setFocus(Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setFocus(0); }
    else if (e.key === 'End') { e.preventDefault(); setFocus(rows.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(rows[i].id); }
  };

  const cols = 'md:grid-cols-[48px_112px_minmax(0,2fr)_minmax(0,1.1fr)_76px_minmax(0,1.2fr)_minmax(0,1.6fr)_64px]';

  return (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-card">
      <div className={`sticky top-16 z-10 hidden rounded-t-2xl gap-3 border-b border-gray-200 bg-gray-50/95 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 backdrop-blur md:grid ${cols}`}>
        <div>Priority</div><div>Reference</div><div>Category and location</div><div>Status</div><div>Escalation</div><div>Station / unit</div><div>Assigned officer</div><div className="text-right">Age</div>
      </div>
      <div ref={body} role="list" aria-label="Incidents" className="divide-y divide-gray-100">
        {loading && !items.length && [0, 1, 2, 3, 4].map((k) => <div key={k} className="px-4 py-3"><Skeleton className="h-9 rounded-lg" /></div>)}
        {!loading && !items.length && <Empty icon="check" title="No incidents match">Try removing a filter or turning on “Show closed”.</Empty>}
        {rows.map((i, idx) => {
          const off = officers(i);
          const sel = selectedId === i.id;
          return (
            <div key={i.id} role="listitem" tabIndex={0} data-row={idx} aria-label={`${i.priority} ${i.ref} ${i.category}`}
              onClick={() => onOpen(i.id)} onFocus={() => setFocus(idx)} onKeyDown={(e) => onKey(e, idx)}
              className={`group relative cursor-pointer px-4 py-3 outline-none transition-colors hover:bg-amber-50/60 focus-visible:bg-amber-50/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-royal md:grid md:items-center md:gap-3 ${cols} ${sel ? 'bg-amber-50' : ''}`}>
              {/* Desktop row */}
              <div className="hidden md:block"><Priority p={i.priority} /></div>
              <div className="ref-num hidden text-xs font-semibold text-navy md:block">{i.ref}</div>
              <div className="hidden min-w-0 md:block">
                <div className="line-clamp-2 break-words text-sm font-semibold leading-snug text-navy" title={i.category}>{i.category}</div>
                <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-500">{i.address ? <><Icon name="pin" className="h-3 w-3 shrink-0" /><span className="truncate">{i.address}</span></> : <span className="text-gray-400">No location given</span>}</div>
              </div>
              <div className="hidden md:block"><Status s={i.status} /></div>
              <div className="hidden md:block">{i.escalationLevel > 0 ? <span className="chip-navy"><Icon name="escalation" className="h-3 w-3" />Level {i.escalationLevel}</span> : <span className="text-xs text-gray-300">—</span>}</div>
              <div className="hidden min-w-0 md:block"><div className="line-clamp-2 break-words text-sm leading-snug text-gray-600">{i.ownerStation?.name ?? <span className="text-gray-400">Not yet routed</span>}</div></div>
              <div className="hidden min-w-0 items-center gap-2 md:flex">
                {off.length ? <><Avatar name={off[0].fullName} className="h-7 w-7 text-[10px]" /><span className="min-w-0 text-sm leading-snug text-gray-700" title={`${off[0].rank} ${off[0].fullName}`}><span className="block text-[11px] text-gray-500">{off[0].rank}</span><span className="line-clamp-2 break-words">{off[0].fullName}{off.length > 1 && <span className="text-gray-400"> +{off.length - 1}</span>}</span></span></> : <span className="text-xs text-gray-400">Unassigned</span>}
              </div>
              <div className="hidden text-right text-xs tabular-nums text-gray-500 md:block" title={fmtTime(i.createdAt)}>{fmtAgo(i.createdAt)}</div>

              {/* Phone: compact two-line row */}
              <div className="flex items-center gap-3 md:hidden">
                <Priority p={i.priority} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2"><span className="min-w-0 break-words text-sm font-semibold leading-snug text-navy">{i.category}</span><span className="ref-num shrink-0 pt-px text-[11px] text-gray-400">{i.ref}</span></div>
                  <div className="mt-1 flex items-center gap-1.5 overflow-hidden text-xs text-gray-500">
                    <Status s={i.status} />
                    {i.escalationLevel > 0 && <span className="chip-navy shrink-0">L{i.escalationLevel}</span>}
                    <span className="truncate">{i.ownerStation?.name ?? 'Not yet routed'}{off.length ? ` · ${off[0].rank} ${off[0].fullName}` : ''}</span>
                  </div>
                </div>
                <span className="shrink-0 text-[11px] tabular-nums text-gray-400">{fmtAgo(i.createdAt)}</span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-gray-300" />
              </div>
            </div>
          );
        })}
      </div>
      {items.length > PAGE && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-gray-100 bg-gray-50/60 px-4 py-2.5 text-xs text-gray-500">
          <span className="tabular-nums">{page * PAGE + 1}–{Math.min(items.length, (page + 1) * PAGE)} of {items.length}</span>
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn-quiet btn-sm" disabled={page === 0} onClick={() => { setPage((p) => p - 1); setFocus(-1); }}><Icon name="chevronLeft" className="h-3.5 w-3.5" />Previous</button>
            <span className="px-1 tabular-nums">Page {page + 1} of {pages}</span>
            <button type="button" className="btn-quiet btn-sm" disabled={page >= pages - 1} onClick={() => { setPage((p) => p + 1); setFocus(-1); }}>Next<Icon name="chevronRight" className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
