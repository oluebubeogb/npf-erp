'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/ui';
import { visibleDocs, type DocSection } from '@/lib/docs';

function Section({ s, open, onToggle }: { s: DocSection; open: boolean; onToggle: () => void }) {
  return (
    <section id={s.id} className="card scroll-mt-24 !p-0 overflow-hidden">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-4 text-left lg:cursor-default">
        <span className={`icon-tile h-9 w-9 shrink-0 ${open ? 'icon-tile-active' : ''}`}><Icon name={s.icon} className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-navy">{s.title}</span>
          <span className="block text-xs text-gray-500">{s.summary}</span>
        </span>
        <a href={`#${s.id}`} onClick={(e) => e.stopPropagation()} aria-label={`Link to ${s.title}`} className="hidden h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-gray-100 hover:text-royal lg:grid">#</a>
        <Icon name="chevronDown" className={`h-4 w-4 shrink-0 text-gray-400 transition-transform lg:hidden ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`${open ? 'block' : 'hidden'} border-t border-gray-100 px-5 py-4 lg:block`}>
        <div className="flex flex-col gap-4 text-sm leading-relaxed text-gray-600">
          {s.blocks.map((b, i) => (
            <div key={i}>
              {b.heading && <div className="mb-1.5 font-semibold text-navy">{b.heading}</div>}
              {b.text && <p>{b.text}</p>}
              {b.steps && (
                <ol className="flex flex-col gap-1.5">
                  {b.steps.map((st, j) => <li key={j} className="flex gap-2.5"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-100 text-[11px] font-semibold text-royal">{j + 1}</span><span>{st}</span></li>)}
                </ol>
              )}
              {b.tips && <ul className="mt-2 flex flex-col gap-1.5 rounded-xl bg-gray-50 p-3">{b.tips.map((t, j) => <li key={j} className="flex gap-2"><Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-royal" /><span>{t}</span></li>)}</ul>}
              {b.link && <Link href={b.link.href} className="btn-quiet btn-sm mt-2">{b.link.label}<Icon name="chevronRight" className="h-3.5 w-3.5" /></Link>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function DocsPage() {
  const { me } = useAuth();
  const sections = useMemo(() => (me ? visibleDocs(me.role) : []), [me]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<string>('');
  const [q, setQ] = useState('');
  const shown = sections.filter((s) => !q || `${s.title} ${s.summary} ${s.keywords}`.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h) { setOpen((o) => new Set(o).add(h)); setTimeout(() => document.getElementById(h)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); }
    else if (sections[0]) setOpen(new Set([sections[0].id]));
  }, [sections]);

  useEffect(() => {
    const root = document.getElementById('main-scroll');
    const obs = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id); },
      { root, rootMargin: '-80px 0px -60% 0px' });
    sections.forEach((s) => { const el = document.getElementById(s.id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [sections, shown.length]);

  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div>
      <PageHeader title="User guide" subtitle="How to use the platform, step by step" icon="book" />
      <div className="grid-cards lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card !p-3">
            <div className="relative mb-2"><Icon name="search" className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" /><input className="input h-9 pl-9 text-sm" placeholder="Find a topic" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <nav className="thin-scroll flex gap-1 overflow-x-auto lg:max-h-[calc(100dvh-200px)] lg:flex-col lg:overflow-y-auto" aria-label="Contents">
              {shown.map((s) => (
                <a key={s.id} href={`#${s.id}`} onClick={() => setOpen((o) => new Set(o).add(s.id))}
                  className={`flex shrink-0 items-start gap-2.5 rounded-xl px-2.5 py-2 text-sm transition ${active === s.id ? 'bg-amber-100 font-medium text-royal' : 'text-gray-600 hover:bg-gray-50 hover:text-navy'}`}>
                  <Icon name={s.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${active === s.id ? 'text-royal' : 'text-gray-400'}`} />
                  <span className="whitespace-nowrap leading-snug lg:whitespace-normal">{s.title}</span>
                </a>
              ))}
            </nav>
          </div>
        </aside>
        <div className="flex flex-col gap-4">
          {shown.map((s) => <Section key={s.id} s={s} open={open.has(s.id) || !!q} onToggle={() => toggle(s.id)} />)}
          {!shown.length && <div className="card text-center text-sm text-gray-500">No topics match.</div>}
        </div>
      </div>
    </div>
  );
}
