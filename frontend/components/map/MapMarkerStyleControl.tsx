'use client';

import { useState } from 'react';
import { Icon } from '../Icon';
import type { StationMarkerStyle } from './CisMap';

const OPTIONS: Array<{ value: StationMarkerStyle; label: string }> = [
  { value: 'circle', label: 'Circle' },
  { value: 'elephant', label: 'Elephant' },
  { value: 'building', label: 'Building' },
];

function Preview({ style }: { style: StationMarkerStyle }) {
  if (style === 'circle') return <span className="h-3.5 w-3.5 rounded-full bg-royal ring-2 ring-white" />;
  if (style === 'building') return <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M3 21h18M6 20V9l6-5 6 5v11M10 20v-5h4v5M8.5 11h.1M15.5 11h.1" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M3 13c0-5 3.5-8.5 8.5-8.5h2c4.5 0 7 3.2 7 7.3v1.5l2.5 2v3h-4v-3h-1.5v5h-3v-5H9v5H6v-5H5.5c-.3 1.8-1 2.7-2.5 2.7H2v-3c1 0 1-1 1-2z" fill="currentColor"/><path d="M8 7c-2.2.4-3.2 1.8-3.2 3.5S5.8 13 7.3 13c2 0 3-1.4 3-3.2S9.5 7.7 8 7z" fill="currentColor"/><circle cx="16" cy="8.5" r=".8" fill="white" /></svg>;
}

export function MapMarkerStyleControl({ value, onChange }: { value: StationMarkerStyle; onChange?: (value: StationMarkerStyle) => void }) {
  const [open, setOpen] = useState(false);
  const selected = OPTIONS.find((x) => x.value === value) ?? OPTIONS[0];
  return <div className="absolute right-[58px] top-3 z-30">
    <button type="button" className="flex h-10 items-center gap-2 rounded-full bg-white px-3 text-xs font-semibold text-navy shadow-ctrl ring-1 ring-black/5 transition hover:text-royal" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`Map display: ${selected.label}`}>
      <Icon name="layers" className="h-4 w-4 text-royal" /><span>Map display</span><Icon name="chevronDown" className={`h-3.5 w-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div role="menu" aria-label="Station map icons" className="absolute right-0 mt-2 w-44 rounded-xl bg-white p-1.5 shadow-pop ring-1 ring-black/10">
      <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Station icons</div>
      {OPTIONS.map((option) => <button key={option.value} type="button" role="menuitemradio" aria-checked={value === option.value} onClick={() => { onChange?.(option.value); setOpen(false); }} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${value === option.value ? 'bg-amber-50 font-semibold text-royal' : 'text-gray-600 hover:bg-gray-50'}`}>
        <span className={`grid h-7 w-7 place-items-center rounded-lg ${value === option.value ? 'bg-white' : 'bg-gray-100'} text-royal`} aria-hidden><Preview style={option.value} /></span><span>{option.label}</span>{value === option.value && <Icon name="check" className="ml-auto h-4 w-4" />}
      </button>)}
    </div>}
  </div>;
}
