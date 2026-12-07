'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, useLive } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { MapView } from '@/components/MapView';
import { Avatar, Empty, ErrorNote, Field, Modal, Notice, PageHeader, Priority, PRIORITY_LABEL, Skeleton, Status, STATUS_LABEL, Switch, useApi } from '@/components/ui';
import { api, fmtAgo, fmtTime } from '@/lib/api';

interface Incident {
  id: string; ref: string; category: string; priority: string; description: string; status: string; lat: number | null; lng: number | null;
  address: string | null; locationEstimated: boolean; createdAt: string; routedAt: string | null; escalationLevel: number;
  suggestedStationId: string | null; suggestedReason: string | null; ownerStationId: string | null; overrideReason: string | null; outcomeCode: string | null;
  ownerStation: { id: string; name: string } | null; suggestedStation: { id: string; name: string } | null;
  assignments: Array<{ id: string; status: string; personnel: { id: string; fullName: string; rank: string; forceNumber?: string } }>;
  events?: Array<{ id: string; type: string; actorId: string | null; data: Record<string, unknown> | null; createdAt: string }>;
}
interface Candidate { stationId: string; name: string; officialCode: string; verified: boolean; distanceM: number; inAor: boolean; onDuty: number; confidence: string; reasons: string[] }

const COLUMNS: Array<{ title: string; hint: string; statuses: string[]; icon: string }> = [
  { title: 'New', hint: 'Needs routing', statuses: ['RECEIVED', 'UNDER_TRIAGE'], icon: 'plus' },
  { title: 'Awaiting acknowledgement', hint: 'Station must confirm', statuses: ['AWAITING_ACK', 'ROUTED'], icon: 'clock' },
  { title: 'Responding', hint: 'Officers working it', statuses: ['ACKNOWLEDGED', 'ASSIGNED', 'EN_ROUTE', 'ON_SCENE'], icon: 'siren' },
  { title: 'Resolved', hint: 'Awaiting close-out', statuses: ['RESOLVED'], icon: 'check' },
];
const FILTERS: Record<string, { label: string; fn: (i: Incident) => boolean }> = {
  unacked: { label: 'Awaiting acknowledgement', fn: (i) => i.status === 'AWAITING_ACK' },
  escalated: { label: 'Escalated', fn: (i) => i.escalationLevel > 0 && ['AWAITING_ACK', 'ROUTED'].includes(i.status) },
  unrouted: { label: 'Not yet routed', fn: (i) => ['RECEIVED', 'UNDER_TRIAGE'].includes(i.status) },
  p1: { label: 'P1 only', fn: (i) => i.priority === 'P1' },
};
const ROUTERS = ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DISPATCHER'];
const SUPERVISORS = [...ROUTERS, 'DPO', 'UNIT_HEAD'];
const CATEGORIES = ['Armed robbery', 'Assault', 'Kidnapping', 'Burglary', 'Domestic violence', 'Public disturbance', 'Road traffic incident', 'Missing person', 'Fire (assist)', 'Other'];
const TERMINAL = ['CLOSED', 'DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'];

function Board() {
  const { me } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const [showClosed, setShowClosed] = useState(params.get('closed') === '1');
  const { data, error, reload, loading } = useApi<Incident[]>(showClosed ? '/incidents' : '/incidents?open=true');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [q, setQ] = useState('');
  const filter = params.get('filter') || '';
  const category = params.get('category') || '';
  const selected = params.get('id');
  useLive(reload, ['incident.updated', 'incident.escalated', 'notification']);
  const setParam = (k: string, v: string | null) => { const p = new URLSearchParams(params.toString()); if (v) p.set(k, v); else p.delete(k); router.replace(`/incidents${p.toString() ? `?${p}` : ''}`); };
  const select = (id: string | null) => setParam('id', id);
  const list = useMemo(() => (data ?? []).filter((i) => (!filter || FILTERS[filter]?.fn(i) !== false) && (!category || i.category.toLowerCase() === category.toLowerCase())
    && (!q || `${i.ref} ${i.category} ${i.address ?? ''} ${i.ownerStation?.name ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [data, filter, category, q]);
  const canCreate = me && me.role !== 'AUDITOR';

  return (
    <div>
      <PageHeader title="Incidents" subtitle="Live board. Updates arrive automatically." icon="siren">
        <Switch checked={showClosed} onChange={(v) => { setShowClosed(v); setParam('closed', v ? '1' : null); }} label="Show closed" />
        {canCreate && <button className="btn-urgent" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />New alert</button>}
      </PageHeader>
      <div className="stack">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative md:w-72"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Filter by ref, place, station…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="thin-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <button onClick={() => { setParam('filter', null); }} className={`btn-sm btn shrink-0 ${!filter ? 'bg-amber-100 text-royal' : 'bg-white text-gray-500 ring-1 ring-gray-200 hover:text-navy'}`}>All</button>
            {Object.entries(FILTERS).map(([k, f]) => <button key={k} onClick={() => setParam('filter', filter === k ? null : k)} className={`btn-sm btn shrink-0 ${filter === k ? 'bg-amber-100 text-royal' : 'bg-white text-gray-500 ring-1 ring-gray-200 hover:text-navy'}`}>{f.label}</button>)}
            {category && <button onClick={() => setParam('category', null)} className="btn-sm btn shrink-0 bg-amber-100 text-royal">{category}<Icon name="x" className="h-3.5 w-3.5" /></button>}
          </div>
        </div>
        <ErrorNote error={error} />
        <div className="grid-cards md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => {
            const items = list.filter((i) => c.statuses.includes(i.status));
            return (
              <div key={c.title} className="flex min-h-[160px] flex-col rounded-2xl bg-gray-100/70 p-3">
                <div className="mb-3 flex items-center gap-2 px-1">
                  <span className="icon-tile h-7 w-7 bg-white"><Icon name={c.icon} className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-navy">{c.title}</div><div className="text-[11px] text-gray-500">{c.hint}</div></div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-600">{items.length}</span>
                </div>
                <div className="flex flex-col gap-2.5">
                  {loading && !data && [0, 1].map((k) => <Skeleton key={k} className="h-24 rounded-xl" />)}
                  {items.map((i) => (
                    <button key={i.id} onClick={() => select(i.id)}
                      className={`card-hover rounded-xl border bg-white p-3.5 text-left shadow-card animate-fade-up ${i.priority === 'P1' ? 'border-l-4 border-gray-200 border-l-navy' : 'border-gray-200'} ${selected === i.id ? 'ring-2 ring-royal' : ''}`}>
                      <div className="flex items-center gap-2"><Priority p={i.priority} /><span className="text-xs font-semibold text-gray-500">{i.ref}</span><span className="ml-auto text-[11px] text-gray-400">{fmtAgo(i.createdAt)}</span></div>
                      <div className="mt-1.5 font-semibold text-navy">{i.category}</div>
                      {i.address && <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-500"><Icon name="pin" className="h-3 w-3 shrink-0" />{i.address}</div>}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5"><Status s={i.status} />{i.ownerStation && <span className="chip-gray">{i.ownerStation.name}</span>}{i.escalationLevel > 0 && <span className="chip-navy"><Icon name="escalation" className="h-3 w-3" />Level {i.escalationLevel}</span>}</div>
                    </button>
                  ))}
                  {data && !items.length && <div className="rounded-xl border border-dashed border-gray-300 px-3 py-6 text-center text-xs text-gray-400">Nothing here</div>}
                </div>
              </div>
            );
          })}
        </div>
        {showClosed && (
          <div className="card rtable-wrap">
            <h2 className="card-title mb-3 hidden md:block">Closed and other outcomes</h2>
            {!list.some((i) => TERMINAL.includes(i.status)) ? <Empty icon="audit" title="No closed incidents" /> : (
              <table className="table rtable"><thead><tr><th>Ref</th><th>Priority</th><th>Category</th><th>Outcome</th><th>Code</th><th>Received</th></tr></thead>
                <tbody>{list.filter((i) => TERMINAL.includes(i.status)).map((i) => (
                  <tr key={i.id} className="cursor-pointer" onClick={() => select(i.id)}><td data-label="Ref" className="font-medium text-navy">{i.ref}</td><td data-label="Priority"><Priority p={i.priority} /></td><td data-label="Category">{i.category}</td><td data-label="Outcome"><Status s={i.status} /></td><td data-label="Code">{i.outcomeCode ?? '—'}</td><td data-label="Received">{fmtTime(i.createdAt)}</td></tr>
                ))}</tbody></table>
            )}
          </div>
        )}
      </div>
      {creating && <CreateIncident onClose={() => { setCreating(false); setParam('new', null); }} onCreated={(id) => { setCreating(false); void reload(); select(id); }} />}
      {selected && <IncidentDetail id={selected} onClose={() => select(null)} onChanged={reload} canRoute={!!me && ROUTERS.includes(me.role)} canSupervise={!!me && SUPERVISORS.includes(me.role)} />}
    </div>
  );
}

function CreateIncident({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ category: CATEGORIES[0], priority: 'P2', description: '', address: '', locationEstimated: false });
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: stations } = useApi<Array<{ id: string; name: string; officialCode: string; lat: number; lng: number; verified: boolean; aor: unknown }>>('/stations');
  async function save() {
    setBusy(true); setError(null);
    try { const r = await api<{ id: string }>('/incidents', { method: 'POST', body: { ...f, ...(pt ? { lat: pt.lat, lng: pt.lng } : {}), address: f.address || undefined } }); onCreated(r.id); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal title="New alert" subtitle="Record what is happening and where" onClose={onClose} wide>
      <div className="stack">
        <ErrorNote error={error} />
        <div className="grid-cards md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Field label="Category"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <div><span className="label">Priority</span>
              <div className="grid grid-cols-4 gap-2">{['P1', 'P2', 'P3', 'P4'].map((p) => (
                <button type="button" key={p} onClick={() => setF({ ...f, priority: p })} className={`btn border ${f.priority === p ? (p === 'P1' ? 'border-navy bg-navy text-yellow' : 'border-royal bg-amber-100 text-royal') : 'border-gray-200 bg-white text-gray-500'}`}>{p}</button>
              ))}</div>
              <p className="hint">{PRIORITY_LABEL[f.priority]}</p>
            </div>
            <Field label="What is happening"><textarea className="input min-h-[96px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Who, what, how many, any weapons…" /></Field>
            <Field label="Address or landmark"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="e.g. Opposite Wuse Market gate 3" /></Field>
            <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" className="h-4 w-4 accent-[#0E0E80]" checked={f.locationEstimated} onChange={(e) => setF({ ...f, locationEstimated: e.target.checked })} />Map point is approximate</label>
          </div>
          <div>
            <span className="label">Location — tap the map</span>
            <MapView stations={stations ?? []} pick={pt} onPick={setPt} height={360} />
            <p className="hint">{pt ? `${pt.lat}, ${pt.lng}` : 'No point set. If unsure, use the address field instead of guessing.'}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || f.description.length < 3 || (!pt && !f.address)} onClick={save}>{busy ? 'Saving…' : 'Create alert'}</button></div>
      </div>
    </Modal>
  );
}

function Ask({ title, cta, onSubmit, onClose, extra }: { title: string; cta: string; onSubmit: (v: string) => void; onClose: () => void; extra?: React.ReactNode }) {
  const [v, setV] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      {extra}
      <textarea className="input min-h-[90px]" autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="Reason (recorded in the audit log)" />
      <div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={v.trim().length < 3} onClick={() => onSubmit(v.trim())}>{cta}</button></div>
    </Modal>
  );
}

function IncidentDetail({ id, onClose, onChanged, canRoute, canSupervise }: { id: string; onClose: () => void; onChanged: () => void; canRoute: boolean; canSupervise: boolean }) {
  const { me } = useAuth();
  const { data: inc, error, reload } = useApi<Incident>(`/incidents/${id}`);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [people, setPeople] = useState<Array<{ id: string; fullName: string; rank: string; onDuty: boolean; orgNode: { name: string } }>>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState('');
  const [ask, setAsk] = useState<{ title: string; cta: string; run: (r: string) => Promise<unknown>; ok: string } | null>(null);

  useLive(() => { void reload(); }, ['incident.updated', 'incident.escalated']);
  const loadCands = useCallback(async () => { try { setCands(await api<Candidate[]>(`/incidents/${id}/suggestions`)); } catch { setCands([]); } }, [id]);
  useEffect(() => { if (inc && canRoute && ['RECEIVED', 'UNDER_TRIAGE', 'AWAITING_ACK'].includes(inc.status)) void loadCands(); }, [inc?.status, canRoute, loadCands]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (inc?.ownerStationId && canSupervise) api('/personnel').then(setPeople).catch(() => setPeople([])); }, [inc?.ownerStationId, canSupervise]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setErr(null); setMsg(null);
    try { await fn(); setMsg(ok); setReason(''); await reload(); onChanged(); } catch (e) { setErr((e as Error).message); }
  }
  if (!inc) return <Modal title="Incident" onClose={onClose} wide><ErrorNote error={error} />{!error && <div className="space-y-3"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-40 w-full" /></div>}</Modal>;
  const terminal = TERMINAL.includes(inc.status);
  const next: Record<string, string> = { RECEIVED: 'UNDER_TRIAGE', ASSIGNED: 'EN_ROUTE', EN_ROUTE: 'ON_SCENE', ON_SCENE: 'RESOLVED' };
  const box = 'rounded-2xl border border-gray-200 p-4';

  return (
    <Modal title={`${inc.category}`} subtitle={`${inc.ref} · received ${fmtTime(inc.createdAt)}`} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-2"><Priority p={inc.priority} /><Status s={inc.status} />{inc.escalationLevel > 0 && <span className="chip-navy"><Icon name="escalation" className="h-3 w-3" />Escalated to level {inc.escalationLevel}</span>}{inc.locationEstimated && <span className="chip-gray">Approximate location</span>}</div>
      <div className="stack">
        {msg && <Notice tone="ok">{msg}</Notice>}
        <ErrorNote error={err} />
        <div className="grid-cards md:grid-cols-2">
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-[15px] leading-relaxed text-ink">{inc.description}</p>
            <div className="grid grid-cols-1 gap-2 rounded-2xl bg-gray-50 p-3.5 text-[13px]">
              <div className="flex gap-2"><Icon name="pin" className="h-4 w-4 shrink-0 text-gray-400" /><span>{inc.address || 'No address'}{inc.lat != null && <span className="text-gray-400"> · {inc.lat.toFixed(5)}, {inc.lng!.toFixed(5)}</span>}</span></div>
              <div className="flex gap-2"><Icon name="station" className="h-4 w-4 shrink-0 text-gray-400" /><span>{inc.ownerStation?.name ?? 'Not routed yet'}{inc.overrideReason && <span className="text-gray-500"> · override: {inc.overrideReason}</span>}</span></div>
            </div>

            {inc.status === 'AWAITING_ACK' && me?.role !== 'AUDITOR' && (
              <button className="btn-urgent h-12 text-[15px]" onClick={() => act(() => api(`/incidents/${id}/acknowledge`, { method: 'POST' }), 'Acknowledged')}><Icon name="check" className="h-5 w-5" />Acknowledge for station</button>
            )}

            {canRoute && ['RECEIVED', 'UNDER_TRIAGE', 'AWAITING_ACK'].includes(inc.status) && (
              <div className={box}>
                <div className="mb-1 font-semibold text-navy">{inc.status === 'AWAITING_ACK' ? 'Reroute to another station' : 'Send to a station'}</div>
                {inc.suggestedReason && <p className="mb-3 text-xs text-gray-500">Suggested: <b className="text-navy">{inc.suggestedStation?.name ?? 'none'}</b> — {inc.suggestedReason}</p>}
                {!cands ? <Skeleton className="h-16 w-full" /> : !cands.length ? <p className="text-xs text-gray-500">No map point, or no station in your area. Set the location first.</p> : (
                  <div className="flex flex-col gap-2">
                    {cands.map((c) => (
                      <div key={c.stationId} className="flex items-center gap-3 rounded-xl border border-gray-100 p-2.5 transition hover:border-gray-200 hover:bg-gray-25">
                        <span className={`icon-tile h-8 w-8 ${c.confidence === 'HIGH' ? 'bg-green-50 text-green' : ''}`}><Icon name="station" className="h-4 w-4" /></span>
                        <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 font-medium text-navy">{c.name}<span className={c.confidence === 'HIGH' ? 'chip-green' : c.confidence === 'MEDIUM' ? 'chip-blue' : 'chip-amber'}>{c.confidence.toLowerCase()} match</span></div><div className="truncate text-xs text-gray-500">{c.reasons.join(' · ')}</div></div>
                        <button className="btn-primary btn-sm" onClick={() => act(() => api(`/incidents/${id}/route`, { method: 'POST', body: { stationId: c.stationId, overrideReason: reason || undefined } }), `Sent to ${c.name}`)}>{c.stationId === inc.suggestedStationId && inc.status !== 'AWAITING_ACK' ? 'Confirm' : 'Send here'}</button>
                      </div>
                    ))}
                    <input className="input" placeholder="Reason (needed to override or reroute)" value={reason} onChange={(e) => setReason(e.target.value)} />
                  </div>
                )}
              </div>
            )}

            {canSupervise && ['ACKNOWLEDGED', 'ASSIGNED', 'EN_ROUTE', 'ON_SCENE'].includes(inc.status) && (
              <div className={box}>
                <div className="mb-2 font-semibold text-navy">Assign officers</div>
                <div className="thin-scroll max-h-44 overflow-y-auto">
                  {people.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-gray-50">
                      <input type="checkbox" className="h-4 w-4 accent-[#0E0E80]" checked={pick.includes(p.id)} onChange={(e) => setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id))} />
                      <Avatar name={p.fullName} className="h-7 w-7 text-[10px]" />
                      <span className="min-w-0 flex-1 truncate">{p.rank} {p.fullName} <span className="text-xs text-gray-400">{p.orgNode.name}</span></span>
                      {p.onDuty ? <span className="chip-green">On duty</span> : <span className="chip-gray">Off</span>}
                    </label>
                  ))}
                </div>
                <button className="btn-primary mt-2" disabled={!pick.length} onClick={() => act(async () => { const r = await api<{ warnings: string[] }>(`/incidents/${id}/assign`, { method: 'POST', body: { personnelIds: pick } }); setPick([]); if (r.warnings.length) throw new Error('Assigned with warnings: ' + r.warnings.join('; ')); }, 'Assigned')}>Assign {pick.length || ''}</button>
              </div>
            )}

            {inc.assignments.length > 0 && (
              <div><div className="mb-2 font-semibold text-navy">Responders</div>
                <div className="flex flex-col gap-2">
                  {inc.assignments.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 px-3 py-2">
                      <Avatar name={a.personnel.fullName} className="h-7 w-7 text-[10px]" /><span className="flex-1">{a.personnel.rank} {a.personnel.fullName}</span>
                      <span className={a.status === 'ACCEPTED' ? 'chip-green' : a.status === 'PENDING' ? 'chip-amber' : 'chip-gray'}>{a.status.toLowerCase()}</span>
                      {a.status === 'PENDING' && me?.role !== 'AUDITOR' && (<>
                        <button className="btn-success btn-sm" onClick={() => act(() => api(`/incidents/${id}/assignments/${a.id}/respond`, { method: 'POST', body: { accept: true } }), 'Accepted')}>Accept</button>
                        <button className="btn-ghost btn-sm" onClick={() => setAsk({ title: 'Decline assignment', cta: 'Decline', ok: 'Declined', run: (r) => api(`/incidents/${id}/assignments/${a.id}/respond`, { method: 'POST', body: { accept: false, reason: r } }) })}>Decline</button>
                      </>)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {me?.role !== 'AUDITOR' && !terminal && (
              <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
                {next[inc.status] && <button className="btn-primary" onClick={() => act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: next[inc.status] } }), 'Updated')}>Mark {STATUS_LABEL[next[inc.status]].toLowerCase()}</button>}
                {inc.status === 'RESOLVED' && (<>
                  <input className="input w-40" placeholder="Outcome code" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
                  <button className="btn-success" disabled={!outcome} onClick={() => act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: 'CLOSED', outcomeCode: outcome } }), 'Closed')}>Close</button>
                </>)}
                <select className="input w-auto" value="" onChange={(e) => { const s = e.target.value; if (s) setAsk({ title: `Mark as ${STATUS_LABEL[s].toLowerCase()}`, cta: 'Confirm', ok: 'Updated', run: (r) => api(`/incidents/${id}/status`, { method: 'POST', body: { status: s, reason: r } }) }); }}>
                  <option value="">Other outcome…</option>{['DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </div>
            )}
            {terminal && canSupervise && <button className="btn-ghost self-start" onClick={() => setAsk({ title: 'Reopen incident', cta: 'Reopen', ok: 'Reopened', run: (r) => api(`/incidents/${id}/status`, { method: 'POST', body: { status: 'ACKNOWLEDGED', reason: r } }) })}><Icon name="refresh" className="h-4 w-4" />Reopen</button>}
          </div>

          <div className="flex flex-col gap-4">
            {inc.lat != null && <MapView incidents={[inc]} height={240} tools={false} />}
            <div>
              <div className="mb-3 font-semibold text-navy">Timeline</div>
              {!inc.events?.length ? <Empty icon="history" title="No events yet" /> : (
                <ol className="thin-scroll relative ml-2 max-h-80 overflow-y-auto border-l border-gray-200 pr-1">
                  {inc.events.map((e) => (
                    <li key={e.id} className="mb-4 ml-5">
                      <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-royal ring-4 ring-white" />
                      <div className="text-[13px] font-medium capitalize text-navy">{e.type.replace(/_/g, ' ').toLowerCase()}</div>
                      <div className="text-[11px] text-gray-400">{fmtTime(e.createdAt)}</div>
                      {e.data && <div className="mt-0.5 text-xs text-gray-600">{Object.entries(e.data).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${v}`).join(' · ')}</div>}
                    </li>
                  ))}
                </ol>
              )}
              {me?.role !== 'AUDITOR' && (
                <div className="mt-2 flex gap-2"><input className="input" placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn-ghost" disabled={!note} onClick={() => act(async () => { await api(`/incidents/${id}/notes`, { method: 'POST', body: { note } }); setNote(''); }, 'Note added')}>Add</button></div>
              )}
            </div>
          </div>
        </div>
      </div>
      {ask && <Ask title={ask.title} cta={ask.cta} onClose={() => setAsk(null)} onSubmit={(r) => { const a = ask; setAsk(null); void act(() => a.run(r), a.ok); }} />}
    </Modal>
  );
}

export default function IncidentsPage() {
  return <Suspense fallback={<div className="skeleton h-64 w-full rounded-2xl" />}><Board /></Suspense>;
}
