'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Card, ErrorNote, Notice, PageHeader, PRIORITY_LABEL, Segmented, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Rule { priority: string; level: number; afterSeconds: number; target: string; active: boolean; version?: number; updatedAt?: string }

/** The ladder an unacknowledged alert climbs. "Station" is where it lands; the rest map to backend targets. */
const LADDER: Array<{ key: string; target: string | null; name: string; who: string; icon: string }> = [
  { key: 'station', target: null, name: 'Station', who: 'Duty desk receives the alert', icon: 'station' },
  { key: 'division', target: 'STATION', name: 'Division', who: 'DPO and station supervisors', icon: 'shield' },
  { key: 'area', target: 'AREA_COMMAND', name: 'Area', who: 'Area Commander’s office', icon: 'hierarchy' },
  { key: 'state', target: 'STATE_COMMAND', name: 'State', who: 'State / FCT Command', icon: 'command' },
  { key: 'zone', target: 'ZONE', name: 'Zone', who: 'Zonal Command (AIG)', icon: 'zone' },
  { key: 'national', target: 'FORCE_HQ', name: 'National', who: 'Force Headquarters', icon: 'layers' },
];
const NAME: Record<string, string> = Object.fromEntries(LADDER.filter((l) => l.target).map((l) => [l.target!, l.name]));
const PRI = ['P1', 'P2', 'P3', 'P4'];

function human(sec: number): string {
  if (sec < 60) return `${sec} sec`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr${h > 1 ? 's' : ''}`;
}

export default function EscalationPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Rule[]>('/escalation/rules');
  const [rules, setRules] = useState<Rule[]>([]);
  const [p, setP] = useState('P1');
  const [edit, setEdit] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setRules(data.filter((r) => r.active)); }, [data]);
  const canEdit = !!me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN'].includes(me.role);
  const steps = useMemo(() => rules.filter((r) => r.priority === p).sort((a, b) => a.level - b.level), [rules, p]);
  const byTarget = new Map(steps.map((s) => [s.target, s]));
  const latest = rules.reduce<Rule | null>((a, r) => (r.updatedAt && (!a?.updatedAt || r.updatedAt > a.updatedAt) ? r : a), null);

  const update = (target: string, minutes: number | null) => {
    const others = rules.filter((r) => !(r.priority === p && r.target === target));
    const next = minutes == null ? others : [...others, { priority: p, level: 0, afterSeconds: Math.max(1, Math.round(minutes * 60)), target, active: true }];
    // renumber levels for this priority by time
    const mine = next.filter((r) => r.priority === p).sort((a, b) => a.afterSeconds - b.afterSeconds).map((r, i) => ({ ...r, level: i + 1 }));
    setRules([...next.filter((r) => r.priority !== p), ...mine]);
  };
  const problems = (() => {
    const order = LADDER.filter((l) => l.target).map((l) => l.target!);
    const out: string[] = [];
    for (const pr of PRI) {
      const s = rules.filter((r) => r.priority === pr).sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target));
      for (let i = 1; i < s.length; i++) if (s[i].afterSeconds <= s[i - 1].afterSeconds) out.push(`${pr}: ${NAME[s[i].target]} must come after ${NAME[s[i - 1].target]}.`);
    }
    return out;
  })();

  async function save() {
    setErr(null); setMsg(null); setBusy(true);
    try {
      await api('/escalation/rules', { method: 'PUT', body: { rules: rules.map(({ priority, level, afterSeconds, target }) => ({ priority, level, afterSeconds, target, active: true })) } });
      setMsg('Saved. New timers apply to alerts routed from now.'); setEdit(false); void reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader title="Escalation" subtitle="What happens when a station does not acknowledge an alert in time" icon="escalation">
        {canEdit && !edit && <button className="btn-ghost" onClick={() => setEdit(true)}><Icon name="edit" className="h-4 w-4" />Edit timers</button>}
        {edit && <><button className="btn-ghost" onClick={() => { setEdit(false); if (data) setRules(data.filter((r) => r.active)); }}>Cancel</button><button className="btn-primary" disabled={busy || problems.length > 0} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button></>}
      </PageHeader>
      <div className="stack">
        <ErrorNote error={error || err} />
        {msg && <Notice tone="ok">{msg}</Notice>}
        {problems.map((x) => <div key={x} className="alert-warn">{x}</div>)}

        <div className="card">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="flex-1"><div className="text-sm text-gray-500">Priority</div><div className="text-lg font-semibold text-navy">{p} · {PRIORITY_LABEL[p]}</div></div>
            <Segmented value={p} onChange={setP} options={PRI.map((x) => ({ value: x, label: x }))} />
          </div>

          {!data ? <div className="mt-6"><SkeletonRows rows={4} /></div> : (
            <ol className="mt-6 grid gap-0 md:grid-cols-6">
              {LADDER.map((l, i) => {
                const r = l.target ? byTarget.get(l.target) : null;
                const on = !l.target || !!r;
                return (
                  <li key={l.key} className="relative flex gap-4 pb-6 md:flex-col md:items-center md:gap-3 md:pb-0 md:text-center">
                    {i < LADDER.length - 1 && <span className={`absolute left-[21px] top-11 h-[calc(100%-2.75rem)] w-0.5 md:left-[calc(50%+26px)] md:top-[21px] md:h-0.5 md:w-[calc(100%-52px)] ${on && (LADDER[i + 1].target ? byTarget.has(LADDER[i + 1].target!) : true) ? 'bg-royal/40' : 'border-l-2 border-dashed border-gray-200 bg-transparent md:border-l-0 md:border-t-2'}`} />}
                    <span className={`relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-2xl transition ${!l.target ? 'bg-navy text-yellow' : on ? 'bg-amber-100 text-royal ring-4 ring-amber-50' : 'bg-gray-100 text-gray-300'}`}><Icon name={l.icon} className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1 md:flex-none">
                      <div className={`font-semibold ${on ? 'text-navy' : 'text-gray-400'}`}>{l.name}</div>
                      <div className="text-xs text-gray-500">{l.who}</div>
                      <div className="mt-1.5">
                        {!l.target ? <span className="chip-navy">At routing</span>
                          : edit ? <MinuteInput value={r ? r.afterSeconds / 60 : null} onChange={(m) => update(l.target!, m)} />
                          : r ? <span className="chip-amber"><Icon name="clock" className="h-3 w-3" />after {human(r.afterSeconds)}</span>
                          : <span className="chip-gray">Not used</span>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="grid-cards lg:grid-cols-2">
          <Card title={`In plain words · ${p}`} icon="info">
            {!steps.length ? <p className="text-sm text-gray-500">No escalation. The alert stays with the station until acknowledged.</p> : (
              <ul className="flex flex-col gap-3 text-sm">
                <li className="flex gap-3"><span className="icon-tile h-8 w-8"><Icon name="station" className="h-4 w-4" /></span><span className="pt-1">The alert goes to the nearest suitable station.</span></li>
                {steps.map((s) => (
                  <li key={s.target} className="flex gap-3"><span className="icon-tile icon-tile-active h-8 w-8"><Icon name="escalation" className="h-4 w-4" /></span>
                    <span className="pt-1">Not acknowledged after <b className="text-navy">{human(s.afterSeconds)}</b>? <b className="text-navy">{NAME[s.target]}</b> is alerted.</span></li>
                ))}
                <li className="flex gap-3"><span className="icon-tile h-8 w-8 bg-green-50 text-green"><Icon name="check" className="h-4 w-4" /></span><span className="pt-1">Once the station acknowledges, escalation stops.</span></li>
              </ul>
            )}
          </Card>
          <Card title="All priorities" icon="clock">
            <div className="flex flex-col gap-3">
              {PRI.map((x) => {
                const s = rules.filter((r) => r.priority === x).sort((a, b) => a.afterSeconds - b.afterSeconds);
                return (
                  <button key={x} onClick={() => setP(x)} className={`flex items-center gap-3 rounded-xl p-2.5 text-left transition ${p === x ? 'bg-amber-50 ring-1 ring-amber-200' : 'hover:bg-gray-50'}`}>
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold ${x === 'P1' ? 'bg-navy text-yellow' : 'bg-gray-100 text-navy'}`}>{x}</span>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-xs text-gray-600">
                      {s.length ? s.map((r, i) => <span key={r.target} className="flex items-center gap-1">{i > 0 && <Icon name="chevronRight" className="h-3 w-3 text-gray-300" />}{NAME[r.target]} <span className="text-gray-400">{human(r.afterSeconds)}</span></span>) : <span className="text-gray-400">No escalation</span>}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-gray-400">Timers count from when the alert is routed. Defaults are pilot settings, not approved NPF standards.{latest?.updatedAt && ` Last changed ${fmtTime(latest.updatedAt)}.`}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function MinuteInput({ value, onChange }: { value: number | null; onChange: (m: number | null) => void }) {
  if (value == null) return <button className="btn-quiet btn-sm" onClick={() => onChange(10)}><Icon name="plus" className="h-3.5 w-3.5" />Add</button>;
  return (
    <div className="inline-flex items-center gap-1">
      <input type="number" min={1} step={1} className="input h-8 w-16 px-2 text-center text-sm" value={Math.round(value * 10) / 10} onChange={(e) => onChange(Math.max(1, parseFloat(e.target.value) || 1))} aria-label="Minutes" />
      <span className="text-xs text-gray-500">min</span>
      <button className="grid h-7 w-7 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-navy" onClick={() => onChange(null)} data-tip="Remove"><Icon name="x" className="h-3.5 w-3.5" /></button>
    </div>
  );
}
