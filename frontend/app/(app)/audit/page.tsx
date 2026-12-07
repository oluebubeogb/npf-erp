'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips } from '@/components/Drill';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Avatar, Empty, ErrorNote, PageHeader, SkeletonRows } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Row { id: string; at: string; action: string; actorRole: string | null; actor: { fullName: string; email: string } | null; targetType: string | null; targetId: string | null; reason: string | null; ip: string | null; flagged: boolean; data: unknown }

const CAT: Array<[RegExp, string]> = [[/^auth\./, 'shield'], [/^incident\./, 'siren'], [/^platform\./, 'zone'], [/^user\./, 'usercog'], [/^personnel\./, 'officers'], [/^station\./, 'station'], [/^escalation\./, 'escalation'], [/^roster\./, 'calendar'], [/^hierarchy\./, 'hierarchy']];
const catIcon = (a: string) => CAT.find(([re]) => re.test(a))?.[1] ?? 'audit';
const human = (a: string) => a.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [action, setAction] = useState(params.get('action') ?? '');
  const router = useRouter();
  const flagged = params.get('flagged') === 'true';
  const setFlagged = (v: boolean) => { const p = new URLSearchParams(params.toString()); if (v) p.set('flagged', 'true'); else p.delete('flagged'); router.replace(`/audit${p.toString() ? `?${p}` : ''}`); };
  const chips: Chip[] = [];
  if (flagged) chips.push({ key: 'flagged', label: 'Flagged only', onRemove: () => setFlagged(false) });
  if (action) chips.push({ key: 'action', label: `Action starts with “${action}”`, onRemove: () => setAction('') });
  const [err, setErr] = useState<string | null>(null);
  const [verify, setVerify] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const canVerify = !!me && ['SUPER_ADMIN', 'AUDITOR'].includes(me.role);
  const load = useCallback(async (before?: string) => {
    try {
      const q = new URLSearchParams({ take: '100' });
      if (action) q.set('action', action); if (flagged) q.set('flagged', 'true'); if (before) q.set('before', before);
      const r = await api<Row[]>(`/audit?${q}`);
      setRows((x) => (before && x ? [...x, ...r] : r)); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [action, flagged]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);
  const runVerify = useCallback(async () => {
    setBusy(true);
    try { const v = await api<{ ok: boolean; checked: number; brokenAt?: string }>('/audit/verify'); setVerify(v.ok ? { ok: true, text: `Tamper-proof chain intact · ${v.checked} events checked` } : { ok: false, text: `Chain broken at event ${v.brokenAt}` }); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }, []);
  const auto = useRef(false);
  useEffect(() => { if (params.get('verify') === '1' && canVerify && !auto.current) { auto.current = true; void runVerify(); } }, [params, canVerify, runVerify]);

  return (
    <div>
      <PageHeader title="Audit log" subtitle={rows ? <>Append-only · <Drill href="/audit" title="View all entries">{rows.length} entries</Drill> · <Drill href="/audit?flagged=true" title="View flagged entries">{rows.filter((r) => r.flagged).length} flagged</Drill></> : 'Append-only. Entries cannot be edited or deleted.'} icon="audit">
        {canVerify && <button className="btn-ghost" disabled={busy} onClick={runVerify}><Icon name="shield" className="h-4 w-4" />{busy ? 'Checking…' : 'Verify chain'}</button>}
      </PageHeader>
      <div className="stack">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative sm:w-80"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Action starts with, e.g. auth." value={action} onChange={(e) => setAction(e.target.value)} /></div>
          <button onClick={() => setFlagged(!flagged)} className={`btn-sm btn self-start ${flagged ? 'bg-amber-100 text-royal' : 'bg-white text-gray-500 ring-1 ring-gray-200'}`}><Icon name="filter" className="h-3.5 w-3.5" />Flagged only</button>
        </div>
        <FilterChips chips={chips} onClear={() => { setFlagged(false); setAction(''); }} count={rows?.length} noun="entry" />
        <ErrorNote error={err} />
        {verify && (
          <div className={`flex items-center gap-3 rounded-2xl p-4 animate-fade-up ${verify.ok ? 'bg-green-50 text-green-700' : 'alert-warn'}`}>
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${verify.ok ? 'bg-white' : ''}`}><Icon name={verify.ok ? 'check' : 'info'} className="h-5 w-5" /></span>
            <span className="font-medium">{verify.text}</span>
          </div>
        )}
        <div className="card rtable-wrap">
          {!rows ? <SkeletonRows /> : !rows.length ? <Empty icon="audit" title="No entries" /> : (
            <>
              <table className="table rtable"><thead><tr><th>Time</th><th>Action</th><th>Who</th><th>Target</th><th>Reason</th><th>IP</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id} className={r.flagged ? 'bg-amber-50/70' : ''}>
                    <td data-label="Time" className="whitespace-nowrap text-xs text-gray-500">{fmtTime(r.at)}</td>
                    <td data-label="Action">
                      <div className="flex items-center gap-2.5">
                        <span className={`icon-tile h-8 w-8 ${r.flagged ? 'icon-tile-active' : ''}`}><Icon name={catIcon(r.action)} className="h-4 w-4" /></span>
                        <div><div className="text-sm font-medium text-navy">{human(r.action)}</div><div className="font-mono text-[11px] text-gray-400">{r.action} · #{r.id}</div></div>
                        {r.flagged && <span className="chip-amber">Flagged</span>}
                      </div>
                    </td>
                    <td data-label="Who">{r.actor ? <div className="flex items-center gap-2"><Avatar name={r.actor.fullName} className="h-7 w-7 text-[10px]" /><div><div className="text-sm">{r.actor.fullName}</div><div className="text-[11px] text-gray-400">{r.actorRole?.replace(/_/g, ' ').toLowerCase()}</div></div></div> : <span className="text-xs text-gray-400">System</span>}</td>
                    <td data-label="Target" className="text-xs">{r.targetType}{r.targetId && <div className="font-mono text-gray-400">{r.targetId.slice(0, 8)}</div>}</td>
                    <td data-label="Reason" className="text-xs">{r.reason || ''}</td>
                    <td data-label="IP" className="font-mono text-xs text-gray-500">{r.ip || ''}</td>
                  </tr>
                ))}</tbody></table>
              {rows.length >= 100 && <div className="mt-3 text-center"><button className="btn-ghost btn-sm" onClick={() => load(rows[rows.length - 1].id)}>Load more</button></div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
export default function AuditPage() { return <Suspense><Inner /></Suspense>; }
