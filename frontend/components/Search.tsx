'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, fmtAgo, ROLE_LABEL, Role } from '@/lib/api';
import { clearRecent, expand, fuzzy, pushRecent, rankPages, recentSearches, type PageHit } from '@/lib/search';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';
import { STATUS_LABEL, TYPE_LABEL } from './ui';

interface Rec { type: 'node' | 'station' | 'officer' | 'user' | 'incident' | 'audit'; id: string; title: string; sub?: string | null; extra?: string | null; kind?: string; score: number; priority?: string; status?: string; escalationLevel?: number; at?: string; verified?: boolean; flagged?: boolean }
interface Item { key: string; group: string; icon: string; title: string; sub?: string; href: string; run?: string; chip?: string }

const GROUPS = ['Suggested', 'Go to', 'Actions', 'Incidents', 'Escalations', 'Stations', 'Commands & formations', 'Officers', 'Users', 'Audit log', 'Recent'];

function toItem(r: Rec): Item {
  switch (r.type) {
    case 'station': return { key: 's' + r.id, group: 'Stations', icon: 'station', title: r.title, sub: [r.sub, r.extra].filter(Boolean).join(' · '), href: `/stations?id=${r.id}`, chip: r.verified ? 'GPS verified' : 'Unverified' };
    case 'node': return { key: 'n' + r.id, group: 'Commands & formations', icon: r.kind === 'ZONE' ? 'zone' : 'hierarchy', title: r.title, sub: `${TYPE_LABEL[r.kind || ''] || ''}${r.sub ? ' · ' + r.sub : ''}`, href: `/hierarchy?id=${r.id}` };
    case 'officer': return { key: 'o' + r.id, group: 'Officers', icon: 'officers', title: r.title, sub: [r.sub, r.extra].filter(Boolean).join(' · '), href: `/personnel?q=${encodeURIComponent(r.title)}` };
    case 'user': return { key: 'u' + r.id, group: 'Users', icon: 'usercog', title: r.title, sub: [ROLE_LABEL[r.kind as Role] || r.kind, r.sub].filter(Boolean).join(' · '), href: `/users?q=${encodeURIComponent(r.sub || r.title)}` };
    case 'incident': return { key: 'i' + r.id, group: (r.escalationLevel ?? 0) > 0 && (r.status === 'AWAITING_ACK' || r.status === 'ROUTED') ? 'Escalations' : 'Incidents', icon: 'siren', title: `${r.title} · ${r.sub ?? ''}`, sub: [STATUS_LABEL[r.status || ''] || r.status, r.extra, r.at ? fmtAgo(r.at) : null].filter(Boolean).join(' · '), href: `/incidents?id=${r.id}`, chip: r.priority };
    case 'audit': return { key: 'a' + r.id, group: 'Audit log', icon: 'audit', title: r.title.replace(/[._]/g, ' '), sub: [r.sub, r.extra, r.at ? fmtAgo(r.at) : null].filter(Boolean).join(' · '), href: `/audit?action=${encodeURIComponent(r.title)}`, chip: r.flagged ? 'Flagged' : undefined };
  }
}

/** Topbar trigger (desktop: search field look; phones: icon). Ctrl/Cmd+K anywhere opens the palette. */
export function SearchTrigger() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName) && !(e.target as HTMLElement)?.isContentEditable) { e.preventDefault(); setOpen(true); }
    };
    const o = () => setOpen(true);
    window.addEventListener('keydown', k); window.addEventListener('npf:search', o);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('npf:search', o); };
  }, []);
  return (
    <>
      <button onClick={() => setOpen(true)} className="group hidden h-10 w-full max-w-md items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-400 transition hover:border-gray-300 hover:bg-white md:flex" aria-label="Search">
        <Icon name="search" className="h-4 w-4 text-gray-400 group-hover:text-royal" />
        <span className="flex-1 truncate text-left">Search stations, officers, alerts…</span>
        <kbd className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 font-sans text-[10.5px] font-semibold text-gray-500">Ctrl K</kbd>
      </button>
      <button onClick={() => setOpen(true)} className="icon-btn md:hidden" aria-label="Search" data-tip="Search"><Icon name="search" /></button>
      {open && <SearchPalette onClose={() => setOpen(false)} />}
    </>
  );
}

export function SearchPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { me, signOut } = useAuth();
  const [q, setQ] = useState('');
  const [recs, setRecs] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  useEffect(() => { setRecent(recentSearches()); }, []);
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = prev; }; }, []);

  const ex = useMemo(() => expand(q), [q]);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setRecs([]); setLoading(false); return; }
    const id = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const p = new URLSearchParams({ q: text });
      if (ex.terms.length) p.set('terms', ex.terms.join('|'));
      if (ex.intents.length) p.set('intents', ex.intents.join(','));
      try {
        const r = await api<{ results: Rec[] }>(`/search/suggest?${p}`);
        if (id === seq.current) setRecs(r.results ?? []);
      } catch { if (id === seq.current) setRecs([]); }
      finally { if (id === seq.current) setLoading(false); }
    }, 140);
    return () => clearTimeout(t);
  }, [q, ex.terms, ex.intents]);

  const items: Item[] = useMemo(() => {
    if (!me) return [];
    const text = q.trim();
    if (!text) {
      const r: Item[] = recent.map((s) => ({ key: 'r' + s, group: 'Recent', icon: 'history', title: s, href: '#q:' + s }));
      const quick = rankPages('', me.role, { terms: [], intents: [], pages: ['/incidents', '/map', '/stations', '/security'], labels: [], corrected: null })
        .map((h) => ({ key: 'p' + h.href, group: 'Go to', icon: h.icon, title: h.label, href: h.href }));
      return [...r, ...quick];
    }
    const out: Item[] = [];
    if (ex.labels.length && ex.intents.length) {
      const params = new URLSearchParams();
      const cat = ex.intents.find((i) => i.startsWith('cat:'));
      const flt = ex.intents.find((i) => !i.startsWith('cat:') && i !== 'open');
      if (flt) params.set('filter', flt); if (cat) params.set('category', cat.slice(4));
      if (ex.intents.includes('closed')) params.set('closed', '1');
      out.push({ key: 'x' + ex.labels[0], group: 'Suggested', icon: 'sparkle', title: ex.labels.join(' · '), sub: 'Show matching incidents', href: `/incidents?${params}` });
    }
    const pages: PageHit[] = rankPages(text, me.role, ex);
    pages.forEach((h) => out.push({ key: h.kind + h.href, group: h.kind === 'page' ? 'Go to' : 'Actions', icon: h.icon, title: h.label, href: h.href, run: h.run }));
    const ranked = recs.map((r) => ({ r, s: Math.max(r.score, fuzzy(text, r.title), r.sub ? fuzzy(text, r.sub) * 0.9 : 0) })).sort((a, b) => b.s - a.s);
    ranked.forEach(({ r }) => out.push(toItem(r)));
    return out.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  }, [q, recs, ex, me, recent]);

  useEffect(() => { setActive(0); }, [items.length, q]);
  useEffect(() => { listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const go = useCallback((it: Item) => {
    if (it.href.startsWith('#q:')) { setQ(it.href.slice(3)); return; }
    if (q.trim()) pushRecent(q.trim());
    onClose();
    if (it.run === 'signout') { void signOut(); return; }
    router.push(it.href);
  }, [q, onClose, router, signOut]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = items[active]; if (it) go(it); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  let idx = -1;
  const groups = GROUPS.map((g) => ({ g, list: items.filter((i) => i.group === g) })).filter((x) => x.list.length);
  return (
    <div className="fixed inset-0 z-[1100] flex items-start justify-center bg-navy-900/40 backdrop-blur-[2px] animate-fade-in sm:p-6 sm:pt-[10vh]" onClick={onClose}>
      <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-pop animate-scale-in sm:h-auto sm:max-h-[72vh] sm:max-w-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
        <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
          <Icon name="search" className="h-5 w-5 text-royal" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search anything you can access…" className="h-10 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-gray-400" aria-label="Search" role="combobox" aria-expanded aria-controls="search-results" aria-activedescendant={`sr-${active}`} />
          {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-200 border-t-royal" />}
          <button className="btn-quiet btn-sm" onClick={onClose}>Esc</button>
        </div>
        {ex.corrected && norm2(ex.corrected) !== norm2(q) && (
          <div className="border-b border-gray-100 bg-amber-50/60 px-4 py-2 text-xs text-gray-600">Showing results for <button className="font-semibold text-royal underline-offset-2 hover:underline" onClick={() => setQ(ex.corrected!)}>{ex.corrected}</button></div>
        )}
        <div ref={listRef} id="search-results" role="listbox" className="thin-scroll flex-1 overflow-y-auto p-2">
          {groups.map(({ g, list }) => (
            <div key={g} className="mb-1">
              <div className="flex items-center px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                <span className="flex-1">{g}</span>
                {g === 'Recent' && <button className="normal-case tracking-normal text-gray-400 hover:text-royal" onClick={() => { clearRecent(); setRecent([]); }}>Clear</button>}
              </div>
              {list.map((it) => {
                idx += 1; const i = idx; const on = i === active;
                return (
                  <button key={it.key} id={`sr-${i}`} data-idx={i} role="option" aria-selected={on} onMouseMove={() => setActive(i)} onClick={() => go(it)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${on ? 'bg-amber-50' : ''}`}>
                    <span className={`icon-tile h-8 w-8 ${on ? 'icon-tile-active' : ''}`}><Icon name={it.icon} className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-medium ${on ? 'text-royal' : 'text-navy'}`}>{it.title}</span>
                      {it.sub && <span className="block truncate text-xs text-gray-500">{it.sub}</span>}
                    </span>
                    {it.chip && <span className={it.chip === 'P1' ? 'chip-navy' : it.chip === 'Flagged' || it.chip === 'Unverified' ? 'chip-amber' : 'chip-gray'}>{it.chip}</span>}
                    {on && <Icon name="arrowRight" className="h-4 w-4 text-royal" />}
                  </button>
                );
              })}
            </div>
          ))}
          {q.trim().length >= 2 && !loading && !items.length && (
            <div className="px-4 py-12 text-center text-sm text-gray-500">No matches you can access for “{q}”.<div className="mt-1 text-xs text-gray-400">Try a station, officer name, force number, alert ref or a word like “pending”.</div></div>
          )}
        </div>
        <div className="hidden items-center gap-4 border-t border-gray-100 px-4 py-2 text-[11px] text-gray-400 sm:flex">
          <span><kbd className="kbd">↑↓</kbd> move</span><span><kbd className="kbd">Enter</kbd> open</span><span><kbd className="kbd">Esc</kbd> close</span>
          <span className="ml-auto">Results respect your access scope</span>
        </div>
      </div>
    </div>
  );
}

const norm2 = (s: string) => s.toLowerCase().trim();
