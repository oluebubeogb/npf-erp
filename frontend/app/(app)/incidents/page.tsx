'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, useLive } from '@/components/AuthProvider';
import { Combobox } from '@/components/Combobox';
import { IncidentList } from '@/components/IncidentList';
import { Icon } from '@/components/Icon';
import { MapView } from '@/components/MapView';
import { Avatar, Empty, ErrorNote, Field, Modal, Notice, OrgNode, PageHeader, Priority, PRIORITY_LABEL, Skeleton, Status, STATUS_LABEL, Switch, useApi } from '@/components/ui';
import { Chip, Drill, FilterChips, qs } from '@/components/Drill';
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
  const priority = params.get('priority') || '';
  const statusParam = params.get('status') || '';
  const scopeId = params.get('scope') || '';
  const stationId = params.get('station') || '';
  const escalatedParam = params.get('escalated') === 'true';
  const ackedParam = params.get('acked') === 'true';
  const urlClosed = params.get('closed') === '1' || TERMINAL.some((t) => statusParam.split(',').includes(t)) || ackedParam;
  const [showClosedState, setShowClosed] = useState(params.get('closed') === '1');
  const showClosed = showClosedState || urlClosed;
  const nodes = useApi<OrgNode[]>('/hierarchy');
  const stations = useApi<Array<{ id: string; name: string }>>('/stations');
  const apiPath = useMemo(() => {
    const p = new URLSearchParams();
    if (!showClosed) p.set('open', 'true');
    if (priority) p.set('priority', priority);
    if (scopeId) p.set('scope', scopeId);
    if (stationId) p.set('station', stationId);
    if (ackedParam) p.set('acked', 'true');
    return `/incidents${p.toString() ? `?${p}` : ''}`;
  }, [showClosed, priority, scopeId, stationId, ackedParam]);
  const { data, error, reload, loading } = useApi<Incident[]>(apiPath);
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [q, setQ] = useState('');
  const filter = params.get('filter') || '';
  const category = params.get('category') || '';
  const selected = params.get('id');
  useLive(reload, ['incident.updated', 'incident.escalated', 'notification']);
  const setParam = (k: string, v: string | null) => { const p = new URLSearchParams(params.toString()); if (v) p.set(k, v); else p.delete(k); router.replace(`/incidents${p.toString() ? `?${p}` : ''}`); };
  const removeParams = (keys: string[]) => { const p = new URLSearchParams(params.toString()); keys.forEach((k) => p.delete(k)); router.replace(`/incidents${p.toString() ? `?${p}` : ''}`); };
  const select = (id: string | null) => setParam('id', id);
  const statusSet = statusParam && statusParam !== 'open' ? statusParam.split(',').filter(Boolean) : null;
  const base = useMemo(() => (data ?? []).filter((i) => (!filter || FILTERS[filter]?.fn(i) !== false) && (!category || i.category.toLowerCase() === category.toLowerCase())
    && (!escalatedParam || i.escalationLevel > 0)
    && (!q || `${i.ref} ${i.category} ${i.address ?? ''} ${i.ownerStation?.name ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [data, filter, category, q, statusParam, escalatedParam]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => base.filter((i) => !statusSet || statusSet.includes(i.status)), [base, statusParam]); // eslint-disable-line react-hooks/exhaustive-deps
  const sort = params.get('sort') || 'newest';
  const sorted = useMemo(() => {
    const t = (x: Incident) => new Date(x.createdAt).getTime();
    const pr = (x: Incident) => ['P1', 'P2', 'P3', 'P4'].indexOf(x.priority);
    const arr = list.slice();
    if (sort === 'oldest') arr.sort((a, b) => t(a) - t(b));
    else if (sort === 'priority') arr.sort((a, b) => pr(a) - pr(b) || t(b) - t(a));
    else if (sort === 'escalation') arr.sort((a, b) => b.escalationLevel - a.escalationLevel || pr(a) - pr(b) || t(a) - t(b));
    else arr.sort((a, b) => t(b) - t(a));
    return arr;
  }, [list, sort]);
  const GROUPS = [...COLUMNS, ...(showClosed ? [{ title: 'Closed', hint: 'Closed and other outcomes', statuses: TERMINAL, icon: 'audit' }] : [])];
  const groupKey = (g: { statuses: string[] }) => g.statuses.join(',');
  const setGroup = (key: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (key) p.set('status', key); else p.delete('status');
    router.replace(`/incidents${p.toString() ? `?${p}` : ''}`);
  };
  const chips: Chip[] = [];
  if (priority) chips.push({ key: 'priority', label: PRIORITY_LABEL[priority] ?? priority.split(',').join(' / '), onRemove: () => removeParams(['priority']) });
  if (statusParam === 'open') chips.push({ key: 'status-open', label: 'Open', onRemove: () => removeParams(['status']) });
  if (statusSet) { const g = [...COLUMNS, { title: 'Closed', statuses: TERMINAL }].find((c) => c.statuses.join(',') === statusParam); chips.push({ key: 'status', label: g ? g.title : statusSet.map((x) => STATUS_LABEL[x] ?? x).join(', '), onRemove: () => removeParams(['status']) }); }
  if (filter && FILTERS[filter]) chips.push({ key: 'filter', label: FILTERS[filter].label, onRemove: () => removeParams(['filter']) });
  if (category) chips.push({ key: 'category', label: `Category: ${category}`, onRemove: () => removeParams(['category']) });
  if (escalatedParam) chips.push({ key: 'escalated', label: 'Escalated', onRemove: () => removeParams(['escalated']) });
  if (ackedParam) chips.push({ key: 'acked', label: 'Acknowledged · routed in last 7 days', onRemove: () => removeParams(['acked']) });
  if (scopeId) chips.push({ key: 'scope', label: `Area: ${nodes.data?.find((n) => n.id === scopeId)?.name ?? 'selected command'}`, onRemove: () => removeParams(['scope']) });
  if (stationId) chips.push({ key: 'station', label: `Station: ${stations.data?.find((n) => n.id === stationId)?.name ?? list.find((i) => i.ownerStationId === stationId)?.ownerStation?.name ?? 'selected station'}`, onRemove: () => removeParams(['station']) });
  const canCreate = me && me.role !== 'AUDITOR';

  return (
    <div>
      <PageHeader title="Incidents" subtitle="Live board. Updates arrive automatically." icon="siren">
        <Switch checked={showClosed} onChange={(v) => {
          setShowClosed(v);
          const p = new URLSearchParams(params.toString());
          if (v) p.set('closed', '1');
          else { p.delete('closed'); p.delete('acked'); if (statusParam && TERMINAL.some((t) => statusParam.split(',').includes(t))) p.delete('status'); }
          router.replace(`/incidents${p.toString() ? `?${p}` : ''}`);
        }} label="Show closed" />
        {canCreate && <button className="btn-urgent" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />New alert</button>}
      </PageHeader>
      <div className="stack">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative md:w-72"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Filter by ref, place, station…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-gray-500 sm:inline">Sort</span>
            <Combobox className="w-44" clearable={false} value={sort} onChange={(v) => setParam('sort', v === 'newest' ? null : v)} ariaLabel="Sort incidents"
              options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'priority', label: 'Priority (P1 first)' }, { value: 'escalation', label: 'Most escalated' }]} />
          </div>
        </div>
        <div className="thin-scroll -mx-1 flex gap-1.5 overflow-x-auto rounded-2xl px-1 pb-1" role="tablist" aria-label="Status groups">
          <div className="inline-flex shrink-0 gap-1 rounded-2xl bg-gray-100 p-1">
            <button type="button" role="tab" aria-selected={!statusParam} onClick={() => setGroup(null)} className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition ${!statusParam ? 'bg-white text-navy shadow-sm' : 'text-gray-500 hover:text-navy'}`}>All<span className={`rounded-full px-1.5 text-[11px] tabular-nums ${!statusParam ? 'bg-amber-100 text-royal' : 'bg-white/70 text-gray-500'}`}>{base.length}</span></button>
            {GROUPS.map((g) => {
              const key = groupKey(g);
              const n = base.filter((i) => g.statuses.includes(i.status)).length;
              const on = statusParam === key;
              return (
                <button key={g.title} type="button" role="tab" aria-selected={on} title={g.hint} onClick={() => setGroup(on ? null : key)} className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition ${on ? 'bg-white text-navy shadow-sm' : 'text-gray-500 hover:text-navy'}`}>
                  {g.title}<span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? 'bg-navy text-yellow' : 'bg-white/70 text-gray-500'}`}>{n}</span>
                </button>
              );
            })}
          </div>
          <div className="ml-1 inline-flex shrink-0 items-center gap-1.5">
            {Object.entries(FILTERS).filter(([k]) => k === 'escalated' || k === 'p1').map(([k, f]) => (
              <button key={k} type="button" onClick={() => setParam('filter', filter === k ? null : k)} className={`btn-sm btn shrink-0 ${filter === k ? 'bg-amber-100 text-royal' : 'bg-white text-gray-500 ring-1 ring-gray-200 hover:text-navy'}`}>{f.label}</button>
            ))}
          </div>
        </div>
        <FilterChips chips={chips} onClear={() => removeParams(['priority', 'status', 'filter', 'category', 'escalated', 'acked', 'scope', 'station'])} count={data ? list.length : undefined} noun="incident" />
        <ErrorNote error={error} />
        <IncidentList items={sorted} loading={loading} onOpen={(id) => select(id)} selectedId={selected}
          resetKey={[priority, statusParam, filter, category, escalatedParam, ackedParam, scopeId, stationId, q, sort].join('|')} />
      </div>
      {creating && <CreateIncident onClose={() => { setCreating(false); setParam('new', null); }} onCreated={(id) => { setCreating(false); void reload(); select(id); }} />}
      {selected && <IncidentDetail id={selected} onClose={() => select(null)} onChanged={reload} canRoute={!!me && ROUTERS.includes(me.role)} canSupervise={!!me && SUPERVISORS.includes(me.role)} />}
    </div>
  );
}

function CreateIncident({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ category: '', priority: '', description: '', address: '', locationEstimated: false });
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
            <div><span className="label">Category</span><Combobox allowCustom options={CATEGORIES.map((c) => ({ value: c, label: c }))} value={f.category} onChange={(v) => setF({ ...f, category: v })} placeholder="Choose or type a category" ariaLabel="Category" /></div>
            <div><span className="label">Priority</span>
              <div className="grid grid-cols-4 gap-2">{['P1', 'P2', 'P3', 'P4'].map((p) => (
                <button type="button" key={p} onClick={() => setF({ ...f, priority: p })} className={`btn border ${f.priority === p ? (p === 'P1' ? 'border-navy bg-navy text-yellow' : 'border-royal bg-amber-100 text-royal') : 'border-gray-200 bg-white text-gray-500'}`}>{p}</button>
              ))}</div>
              <p className="hint">{f.priority ? PRIORITY_LABEL[f.priority] : 'Choose a priority. P1 means life at risk.'}</p>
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
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.category.trim() || !f.priority || f.description.length < 3 || (!pt && !f.address)} onClick={save}>{busy ? 'Saving…' : 'Create alert'}</button></div>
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
  const [pick, setPick] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState('');
  const [ask, setAsk] = useState<{ title: string; cta: string; run: (r: string) => Promise<unknown>; ok: string } | null>(null);

  useLive(() => { void reload(); }, ['incident.updated', 'incident.escalated']);
  const loadCands = useCallback(async () => { try { setCands(await api<Candidate[]>(`/incidents/${id}/suggestions`)); } catch { setCands([]); } }, [id]);
  useEffect(() => { if (inc && canRoute && ['RECEIVED', 'UNDER_TRIAGE', 'AWAITING_ACK'].includes(inc.status)) void loadCands(); }, [inc?.status, canRoute, loadCands]); // eslint-disable-line react-hooks/exhaustive-deps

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
            <p className="text-[14px] leading-relaxed text-ink">{inc.description}</p>
            <div className="grid grid-cols-1 gap-2 rounded-2xl bg-gray-50 p-3.5 text-[12px]">
              <div className="flex gap-2"><Icon name="pin" className="h-4 w-4 shrink-0 text-gray-400" /><span className="min-w-0 break-words">{inc.address || 'No address'}{inc.lat != null && <span className="text-gray-400"> · {inc.lat.toFixed(5)}, {inc.lng!.toFixed(5)}</span>}</span></div>
              <div className="flex gap-2"><Icon name="station" className="h-4 w-4 shrink-0 text-gray-400" /><span>{inc.ownerStation?.name ?? 'Not routed yet'}{inc.overrideReason && <span className="text-gray-500"> · override: {inc.overrideReason}</span>}</span></div>
            </div>

            {inc.status === 'AWAITING_ACK' && me?.role !== 'AUDITOR' && (
              <button className="btn-urgent h-12 text-[14px]" onClick={() => act(() => api(`/incidents/${id}/acknowledge`, { method: 'POST' }), 'Acknowledged')}><Icon name="check" className="h-5 w-5" />Acknowledge for station</button>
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
                        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium text-navy">{c.name}<span className={c.confidence === 'HIGH' ? 'chip-green' : c.confidence === 'MEDIUM' ? 'chip-blue' : 'chip-amber'}>{c.confidence.toLowerCase()} match</span></div><div className="text-xs text-gray-500 sm:truncate">{c.reasons.join(' · ')}</div></div>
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
                <Combobox multiple lookup="officer" lookupParams={{ incidentId: id }} limit={30} values={pick} onValuesChange={setPick} value="" onChange={() => {}}
                  placeholder="Type a name, rank, force number or unit…" emptyText="No officer matches" ariaLabel="Assign officers" />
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
                <Combobox className="w-48" clearable={false} options={['DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].map((s) => ({ value: s, label: STATUS_LABEL[s] }))} value="" onChange={(s) => { if (s) setAsk({ title: `Mark as ${STATUS_LABEL[s].toLowerCase()}`, cta: 'Confirm', ok: 'Updated', run: (r) => api(`/incidents/${id}/status`, { method: 'POST', body: { status: s, reason: r } }) }); }} placeholder="Other outcome…" ariaLabel="Other outcome" />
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
                      <div className="text-[12px] font-medium capitalize text-navy">{e.type.replace(/_/g, ' ').toLowerCase()}</div>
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
