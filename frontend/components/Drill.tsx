'use client';

import Link from 'next/link';
import { Icon } from './Icon';

/**
 * A number that opens the records behind it. Hover underlines and tints; keyboard focus shows a ring.
 * `title` describes where it goes, e.g. "View open P1 incidents".
 */
export function Drill({ href, children, title, className = '', onClick }: { href: string; children: React.ReactNode; title: string; className?: string; onClick?: React.MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <Link href={href} title={title} aria-label={title} onClick={onClick}
      className={`drill inline-flex items-baseline gap-1 rounded-md tabular-nums underline-offset-4 transition hover:text-royal hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal focus-visible:ring-offset-2 ${className}`}>
      {children}
    </Link>
  );
}

export interface Chip { key: string; label: string; onRemove: () => void }

/** Removable summary of the filters applied from the URL, with a "Clear all". */
export function FilterChips({ chips, onClear, count, noun = 'record' }: { chips: Chip[]; onClear: () => void; count?: number; noun?: string }) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 animate-fade-in" aria-live="polite">
      <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500"><Icon name="filter" className="h-3.5 w-3.5" />Showing</span>
      {chips.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-1 pl-2.5 pr-1 text-xs font-semibold text-royal">
          {c.label}
          <button type="button" onClick={c.onRemove} aria-label={`Remove filter: ${c.label}`} className="grid h-5 w-5 place-items-center rounded-full transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><Icon name="x" className="h-3 w-3" /></button>
        </span>
      ))}
      {count != null && <span className="text-xs text-gray-400">· {count} {noun}{count === 1 ? '' : 's'}</span>}
      {chips.length > 1 && <button type="button" onClick={onClear} className="text-xs font-medium text-gray-500 underline-offset-2 hover:text-navy hover:underline">Clear all</button>}
    </div>
  );
}

/** Builds a query string from a record, skipping empty values. */
export function qs(o: Record<string, string | number | boolean | null | undefined>) {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== '' && v !== false) p.set(k, v === true ? 'true' : String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
}
