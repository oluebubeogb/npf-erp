'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { expand, fuzzy, norm } from '@/lib/search';
import { Icon } from './Icon';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
function Avatar({ name, className = 'h-9 w-9 text-xs' }: { name: string; className?: string }) {
  return <span className={`grid shrink-0 place-items-center rounded-full bg-royal-50 font-semibold text-royal ${className}`}>{initials(name)}</span>;
}

export interface ComboOption {
  value: string;
  label: string;
  sub?: string | null;
  group?: string | null;
  keywords?: string;
  disabled?: boolean;
  /** Show avatar initials of this name before the label. */
  avatar?: string;
  /** Small chips after the text, e.g. "On duty", "Same station". */
  badges?: Array<{ text: string; tone?: 'green' | 'blue' | 'gray' }>;
}

export interface ComboboxProps {
  value: string;
  onChange: (value: string, option?: ComboOption | null) => void;
  /** Local options (filtered with the fuzzy matcher). */
  options?: ComboOption[];
  /** Server-side lookup: /search/lookup?type=… (scope-checked, limited). */
  lookup?: 'station' | 'node' | 'officer' | 'user';
  /** Label to show for `value` when it is not in the loaded options (e.g. after reload). */
  valueLabel?: string | null;
  placeholder?: string;
  emptyText?: string;
  /** Let the user keep what they typed as a custom value (e.g. incident category). */
  allowCustom?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  limit?: number;
  className?: string;
  id?: string;
  ariaLabel?: string;
  /** Multi-select: chosen values stay as removable chips above the field; picking toggles and keeps the list open. */
  multiple?: boolean;
  values?: string[];
  onValuesChange?: (values: string[]) => void;
  /** Extra query for the lookup, e.g. { incidentId } to rank on-duty and nearby officers first. */
  lookupParams?: Record<string, string>;
}

const CUSTOM = '__custom__';

function score(q: string, o: ComboOption) {
  if (!q) return 1;
  const text = `${o.label} ${o.sub ?? ''} ${o.keywords ?? ''}`;
  let s = fuzzy(q, text);
  // Synonyms ("eko" → Lagos, "accident" → road traffic incident) also count.
  for (const t of expand(q).terms) s = Math.max(s, fuzzy(t, text) * 0.9);
  return s;
}

/** Marks the parts of `text` that match the query (whole query or each word, case-insensitive). */
export function Highlight({ text, q }: { text: string; q: string }) {
  const terms = [q.trim(), ...q.trim().split(/\s+/)].filter((t) => t.length >= 1);
  if (!terms.length) return <>{text}</>;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${[...new Set(terms)].sort((a, b) => b.length - a.length).map(esc).join('|')})`, 'ig');
  const parts = text.split(re);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="rounded-[3px] bg-amber-100 px-0 text-royal">{p}</mark> : <span key={i}>{p}</span>))}</>;
}

/**
 * Searchable picker: type to filter (typo tolerant), arrow keys / Enter / Escape, matched text highlighted,
 * grouped options, clear button, empty state, capped list height, optional server-side lookup with debounce,
 * optional free text. On phones it opens as a bottom sheet with its own search box.
 */
type LookupRow = { id: string; label: string; sub?: string; kind?: string; rank?: string; forceNumber?: string; unit?: string; onDuty?: boolean; sameStation?: boolean; distanceM?: number | null };

function fromLookup(x: LookupRow, officer: boolean): ComboOption {
  if (officer && x.rank !== undefined) {
    const dist = x.distanceM == null ? null : x.distanceM < 1000 ? `${Math.round(x.distanceM)} m` : `${(x.distanceM / 1000).toFixed(1)} km`;
    const badges: ComboOption['badges'] = [];
    if (x.onDuty) badges.push({ text: 'On duty', tone: 'green' }); else badges.push({ text: 'Off duty', tone: 'gray' });
    if (x.sameStation) badges.push({ text: 'Same station', tone: 'blue' });
    return { value: x.id, label: `${x.rank} ${x.label}`.trim(), sub: [x.forceNumber, x.unit, dist].filter(Boolean).join(' · ') || null, avatar: x.label, badges, keywords: `${x.forceNumber ?? ''} ${x.unit ?? ''}` };
  }
  return { value: x.id, label: x.label, sub: [x.sub, x.kind && x.kind !== x.sub ? x.kind.replace(/_/g, ' ').toLowerCase() : null].filter(Boolean).join(' · ') || null };
}

const BADGE = { green: 'chip-green', blue: 'chip-blue', gray: 'chip-gray' };

export function Combobox({ value, onChange, options = [], lookup, valueLabel, placeholder = 'Select…', emptyText = 'No matches',
  allowCustom = false, clearable = true, disabled, limit = 25, className = '', id, ariaLabel, multiple = false, values = [], onValuesChange, lookupParams }: ComboboxProps) {
  const extra = JSON.stringify(lookupParams ?? {});
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<ComboOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const [known, setKnown] = useState<Record<string, ComboOption>>({});
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const f = () => setMobile(mq.matches);
    f(); mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);

  // Server-side lookup, debounced.
  useEffect(() => {
    if (!lookup || !open) return;
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const ex = expand(q);
        const qs = new URLSearchParams({ type: lookup, q, limit: String(limit) });
        Object.entries(JSON.parse(extra) as Record<string, string>).forEach(([k, v]) => v && qs.set(k, v));
        const r = await api<{ results: LookupRow[] }>(`/search/lookup?${qs}`);
        let rows = r.results ?? [];
        if (!rows.length && ex.terms.length) {
          const q2 = new URLSearchParams(qs); q2.set('q', ex.terms[0]);
          const r2 = await api<{ results: LookupRow[] }>(`/search/lookup?${q2}`);
          rows = r2.results ?? [];
        }
        if (!live) return;
        const opts = rows.map((x) => fromLookup(x, lookup === 'officer'));
        setRemote(opts);
        setKnown((k) => { const n = { ...k }; opts.forEach((o) => { n[o.value] = o; }); return n; });
      } catch { if (live) setRemote([]); }
      finally { if (live) setLoading(false); }
    }, q ? 220 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [lookup, q, open, limit, extra]);

  const filtered = useMemo(() => {
    if (lookup) return (remote ?? []).slice(0, limit);
    const scored = options.map((o, i) => ({ o, i, s: score(q, o) })).filter((x) => x.s >= (q ? 0.3 : 0));
    if (q) scored.sort((a, b) => b.s - a.s || a.i - b.i);
    const out = scored.map((x) => x.o);
    if (allowCustom) {
      const t = q.trim();
      if (t && !options.some((o) => norm(o.label) === norm(t))) out.push({ value: CUSTOM, label: t });
    }
    return out;
  }, [lookup, remote, options, q, allowCustom, limit]);

  const selected = useMemo(() => {
    if (!value) return null;
    return options.find((o) => o.value === value) ?? known[value] ?? (valueLabel ? { value, label: valueLabel } : allowCustom ? { value, label: value } : null);
  }, [value, options, known, valueLabel, allowCustom]);

  const place = useCallback(() => {
    const el = root.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < 280 && r.top > below;
    const width = Math.max(r.width, 220);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up });
  }, []);

  const openIt = () => { if (disabled) return; setQ(''); setActive(0); place(); setOpen(true); };
  const close = () => { setOpen(false); setQ(''); };

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (root.current?.contains(t) || panel.current?.contains(t)) return;
      close();
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const t = setTimeout(() => input.current?.focus(), mobile ? 60 : 0);
    if (mobile) { const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = prev; document.removeEventListener('mousedown', onDoc); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); clearTimeout(t); }; }
    return () => { document.removeEventListener('mousedown', onDoc); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); clearTimeout(t); };
  }, [open, place, mobile]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const pick = (o: ComboOption) => {
    if (o.disabled) return;
    if (multiple) {
      setKnown((k) => ({ ...k, [o.value]: o }));
      onValuesChange?.(values.includes(o.value) ? values.filter((v) => v !== o.value) : [...values, o.value]);
      setQ('');
      input.current?.focus();
      return;
    }
    if (o.value === CUSTOM) onChange(o.label.trim(), null);
    else { setKnown((k) => ({ ...k, [o.value]: o })); onChange(o.value, o); }
    close();
  };
  const chosen = multiple ? values.map((v) => options.find((o) => o.value === v) ?? known[v] ?? { value: v, label: v }) : [];

  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openIt(); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(filtered.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(Math.max(0, filtered.length - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const o = filtered[active];
      if (o) pick(o);
      else if (allowCustom && q.trim()) { onChange(q.trim(), null); close(); }
    } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close();
  };

  const listId = `${uid}-list`;
  const showSearchInline = !mobile;

  const list = (
    <div ref={listRef} id={listId} role="listbox" className={`thin-scroll overflow-y-auto overscroll-contain p-1.5 ${mobile ? 'flex-1' : 'max-h-[264px]'}`}>
      {loading && !filtered.length ? (
        <div className="flex flex-col gap-2 p-2">{[0, 1, 2].map((k) => <div key={k} className="skeleton h-8 rounded-lg" />)}</div>
      ) : !filtered.length ? (
        <div className="flex flex-col items-center gap-1.5 px-3 py-6 text-center">
          <span className="icon-tile h-9 w-9"><Icon name="search" className="h-4 w-4" /></span>
          <div className="text-sm font-medium text-navy">{emptyText}</div>
          {q && <div className="text-xs text-gray-400">Try a shorter or different spelling.</div>}
        </div>
      ) : filtered.map((o, i) => {
        const prev = i > 0 ? filtered[i - 1].group : undefined;
        const header = o.group && o.group !== prev ? <div key={`g${i}`} className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{o.group}</div> : null;
        const on = multiple ? values.includes(o.value) : o.value === value;
        return (
          <div key={`${o.value}-${i}`}>
            {header}
            <div role="option" aria-selected={on} data-i={i} id={`${uid}-o${i}`}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${i === active ? 'bg-amber-50 text-navy' : 'text-ink'} ${o.disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
              {o.value === CUSTOM ? <Icon name="plus" className="h-4 w-4 shrink-0 text-royal" /> : null}
              {multiple && <span className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border ${on ? 'border-royal bg-royal text-white' : 'border-gray-300 bg-white'}`}>{on && <Icon name="check" className="h-3 w-3" />}</span>}
              {o.avatar && <Avatar name={o.avatar} className="h-7 w-7 text-[10px]" />}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{o.value === CUSTOM ? <>Use “{o.label}”</> : <Highlight text={o.label} q={q} />}</div>
                {o.sub && <div className="truncate text-xs text-gray-500"><Highlight text={o.sub} q={q} /></div>}
              </div>
              {o.badges?.map((b) => <span key={b.text} className={`${BADGE[b.tone ?? 'gray']} shrink-0`}>{b.text}</span>)}
              {!multiple && on && <Icon name="check" className="h-4 w-4 shrink-0 text-royal" />}
            </div>
          </div>
        );
      })}
    </div>
  );

  const searchBox = (
    <div className="relative border-b border-gray-100 p-2">
      <Icon name="search" className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={allowCustom ? 'Type to search or add…' : 'Type to search…'}
        className="h-10 w-full rounded-lg bg-gray-50 pl-9 pr-3 text-sm text-ink outline-none ring-1 ring-transparent placeholder:text-gray-400 focus:bg-white focus:ring-soft"
        role="combobox" aria-expanded aria-controls={listId} aria-autocomplete="list" aria-activedescendant={filtered[active] ? `${uid}-o${active}` : undefined} autoComplete="off" />
    </div>
  );

  const chips = multiple && chosen.length > 0 && (
    <div className="flex flex-wrap gap-1.5 px-1 pb-2">
      {chosen.map((o) => (
        <span key={o.value} className="inline-flex items-center gap-1.5 rounded-full bg-royal-50 py-1 pl-1 pr-1 text-xs font-semibold text-royal animate-scale-in">
          {o.avatar && <Avatar name={o.avatar} className="h-5 w-5 text-[9px]" />}
          <span className={`truncate ${o.avatar ? '' : 'pl-1.5'}`}>{o.label}</span>
          <button type="button" aria-label={`Remove ${o.label}`} onClick={() => onValuesChange?.(values.filter((v) => v !== o.value))} className="grid h-5 w-5 place-items-center rounded-full hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><Icon name="x" className="h-3 w-3" /></button>
        </span>
      ))}
    </div>
  );

  const popup = open && typeof document !== 'undefined' && createPortal(
    mobile ? (
      <div className="fixed inset-0 z-[1300] flex items-end bg-navy-900/40 backdrop-blur-[2px] animate-fade-in" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div ref={panel} className="flex max-h-[80dvh] min-h-[45dvh] w-full flex-col rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl animate-slide-up" role="dialog" aria-modal="true">
          <div className="flex items-center justify-between px-4 pb-1 pt-3">
            <span className="mx-auto h-1.5 w-10 rounded-full bg-gray-200" />
          </div>
          <div className="flex items-center justify-between px-4 pb-1">
            <span className="text-sm font-semibold text-navy">{ariaLabel || placeholder}</span>
            <button type="button" onClick={close} className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-gray-100" aria-label="Close"><Icon name="x" className="h-4 w-4" /></button>
          </div>
          {searchBox}
          {chips && <div className="border-b border-gray-100 px-2 pt-2">{chips}</div>}
          {list}
          {multiple && <div className="border-t border-gray-100 p-3"><button type="button" className="btn-primary w-full" onClick={close}>Done{values.length ? ` · ${values.length} selected` : ''}</button></div>}
        </div>
      </div>
    ) : pos && (
      <div ref={panel} style={{ position: 'fixed', left: pos.left, top: pos.up ? undefined : pos.top, bottom: pos.up ? window.innerHeight - pos.top : undefined, width: Math.max(pos.width, 220), zIndex: 1300 }}
        className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_12px_32px_-8px_rgba(19,23,75,.22)] animate-scale-in">
        {searchBox}
        {list}
      </div>
    ),
    document.body,
  );

  return (
    <div ref={root} className={`relative ${className}`}>
      {!mobile && chips}
      <div id={id} role="combobox" tabIndex={disabled ? -1 : 0} aria-disabled={disabled || undefined} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={ariaLabel}
        onClick={() => (open ? close() : openIt())} onKeyDown={onKey}
        className={`input flex cursor-pointer items-center gap-2 pr-2 text-left focus-visible:border-royal focus-visible:ring-4 focus-visible:ring-soft-100 ${open ? 'border-royal ring-4 ring-soft-100' : ''} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
        <span className={`min-w-0 flex-1 truncate ${!multiple && selected ? 'text-ink' : 'text-gray-400'}`}>{multiple ? (values.length ? `${values.length} selected · add more…` : placeholder) : selected ? selected.label : placeholder}</span>
        {clearable && (multiple ? values.length > 0 : !!value) && !disabled && (
          <span role="button" tabIndex={-1} aria-label="Clear" onClick={(e) => { e.stopPropagation(); if (multiple) onValuesChange?.([]); else onChange('', null); }}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-navy"><Icon name="x" className="h-3.5 w-3.5" /></span>
        )}
        <Icon name="chevronDown" className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>
      {showSearchInline ? popup : popup}
    </div>
  );
}

/** Short fixed list as buttons (e.g. P1–P4, a few types). */
export function ChoiceButtons({ value, options, onChange, className = '' }: { value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`} role="radiogroup">
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={value === o.value} key={o.value} onClick={() => onChange(o.value)}
          className={`btn-sm btn border ${value === o.value ? 'border-royal bg-amber-100 text-royal' : 'border-gray-200 bg-white text-gray-500 hover:text-navy'}`}>{o.label}</button>
      ))}
    </div>
  );
}
