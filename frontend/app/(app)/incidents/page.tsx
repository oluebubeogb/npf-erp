'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, useLive } from '@/components/AuthProvider';
import { MapView } from '@/components/MapView';
import { ErrorNote, Modal, PageHeader, Priority, Status, STATUS_LABEL, useApi } from '@/components/ui';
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

const COLUMNS: Array<{ title: string; statuses: string[] }> = [
  { title: 'New / triage', statuses: ['RECEIVED', 'UNDER_TRIAGE'] },
  { title: 'Awaiting ack', statuses: ['AWAITING_ACK', 'ROUTED'] },
  { title: 'Active', statuses: ['ACKNOWLEDGED', 'ASSIGNED', 'EN_ROUTE', 'ON_SCENE'] },
  { title: 'Resolved', statuses: ['RESOLVED'] },
];
const ROUTERS = ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DISPATCHER'];
const SUPERVISORS = [...ROUTERS, 'DPO', 'UNIT_HEAD'];
const CATEGORIES = ['Armed robbery', 'Assault', 'Kidnapping', 'Burglary', 'Domestic violence', 'Public disturbance', 'Road traffic incident', 'Missing person', 'Fire (assist)', 'Other'];

function Board() {
  const { me } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const [showClosed, setShowClosed] = useState(false);
  const { data, error, reload } = useApi<Incident[]>(showClosed ? '/incidents' : '/incidents?open=true');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const selected = params.get('id');
  useLive(reload, ['incident.updated', 'incident.escalated', 'notification']);
  const select = (id: string | null) => router.replace(id ? `/incidents?id=${id}` : '/incidents');
  const list = data ?? [];
  const canCreate = me && me.role !== 'AUDITOR';

  return (
    <div>
      <PageHeader title="Incidents">
        <label className="flex items-center gap-1 text-sm text-gray-600"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed</label>
        {canCreate && <button className="btn-urgent" onClick={() => setCreating(true)}>New alert</button>}
      </PageHeader>
      <ErrorNote error={error} />
      <div className="grid gap-3 lg:grid-cols-4">
        {COLUMNS.map((c) => {
          const items = list.filter((i) => c.statuses.includes(i.status));
          return (
            <div key={c.title} className="rounded-lg bg-gray-50 p-2">
              <div className="mb-2 flex items-center px-1 text-xs font-bold uppercase text-gray-600">{c.title}<span className="ml-auto">{items.length}</span></div>
              <div className="flex flex-col gap-2">
                {items.map((i) => (
                  <button key={i.id} onClick={() => select(i.id)}
                    className={`rounded-md border p-2 text-left text-sm shadow-sm ${i.priority === 'P1' ? 'border-navy bg-navy text-white' : 'border-gray-200 bg-white'} ${selected === i.id ? 'ring-2 ring-yellow' : ''}`}>
                    <div className="flex items-center gap-1"><Priority p={i.priority} /><span className="font-semibold">{i.ref}</span><span className="ml-auto text-xs opacity-75">{fmtAgo(i.createdAt)}</span></div>
                    <div className={`mt-1 font-medium ${i.priority === 'P1' ? 'text-yellow' : 'text-navy'}`}>{i.category}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs opacity-90"><Status s={i.status} />{i.ownerStation && <span>{i.ownerStation.name}</span>}{i.escalationLevel > 0 && <span className="badge bg-yellow text-ink">Esc L{i.escalationLevel}</span>}</div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {showClosed && (
        <div className="card mt-4"><h2 className="h2 mb-2">Closed and other outcomes</h2>
          <table className="table"><tbody>{list.filter((i) => !COLUMNS.some((c) => c.statuses.includes(i.status))).map((i) => (
            <tr key={i.id} className="cursor-pointer hover:bg-gray-50" onClick={() => select(i.id)}><td>{i.ref}</td><td><Priority p={i.priority} /></td><td>{i.category}</td><td><Status s={i.status} /></td><td>{i.outcomeCode}</td><td>{fmtTime(i.createdAt)}</td></tr>
          ))}</tbody></table>
        </div>
      )}
      {creating && <CreateIncident onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); void reload(); select(id); }} />}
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
    try {
      const r = await api<{ id: string }>('/incidents', { method: 'POST', body: { ...f, ...(pt ? { lat: pt.lat, lng: pt.lng } : {}), address: f.address || undefined } });
      onCreated(r.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal title="New alert" onClose={onClose} wide>
      <ErrorNote error={error} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div><label className="label">Category</label><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className="label">Priority</label>
            <div className="flex gap-2">{['P1', 'P2', 'P3', 'P4'].map((p) => (
              <button type="button" key={p} onClick={() => setF({ ...f, priority: p })} className={`btn flex-1 border ${f.priority === p ? (p === 'P1' ? 'border-navy bg-navy text-yellow' : 'border-royal bg-royal text-white') : 'border-gray-200 bg-white text-navy'}`}>{p}</button>
            ))}</div>
            <p className="mt-1 text-xs text-gray-500">P1 = immediate threat to life.</p>
          </div>
          <div><label className="label">What is happening</label><textarea className="input min-h-[90px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div><label className="label">Address or landmark</label><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.locationEstimated} onChange={(e) => setF({ ...f, locationEstimated: e.target.checked })} /> Map point is estimated (from landmark/address)</label>
          <button className="btn-primary" disabled={busy || f.description.length < 3 || (!pt && !f.address)} onClick={save}>{busy ? 'Saving…' : 'Create alert'}</button>
        </div>
        <div>
          <label className="label">Location — click the map</label>
          <MapView stations={stations ?? []} pick={pt} onPick={setPt} height={360} />
          <p className="mt-1 text-xs text-gray-500">{pt ? `${pt.lat}, ${pt.lng}` : 'No point set. Do not guess: use the address field if unsure.'}</p>
        </div>
      </div>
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

  useLive(() => { void reload(); }, ['incident.updated', 'incident.escalated']);
  const loadCands = useCallback(async () => { try { setCands(await api<Candidate[]>(`/incidents/${id}/suggestions`)); } catch { setCands([]); } }, [id]);
  useEffect(() => { if (inc && canRoute && ['RECEIVED', 'UNDER_TRIAGE', 'AWAITING_ACK'].includes(inc.status)) void loadCands(); }, [inc?.status, canRoute, loadCands]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (inc?.ownerStationId && canSupervise) api('/personnel').then(setPeople).catch(() => setPeople([]));
  }, [inc?.ownerStationId, canSupervise]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setErr(null); setMsg(null);
    try { await fn(); setMsg(ok); setReason(''); await reload(); onChanged(); } catch (e) { setErr((e as Error).message); }
  }
  if (!inc) return <Modal title="Incident" onClose={onClose}><ErrorNote error={error} />{!error && 'Loading…'}</Modal>;
  const myAssignment = inc.assignments.find((a) => a.status === 'PENDING');
  const terminal = ['CLOSED', 'DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].includes(inc.status);
  const next: Record<string, string> = { RECEIVED: 'UNDER_TRIAGE', ASSIGNED: 'EN_ROUTE', EN_ROUTE: 'ON_SCENE', ON_SCENE: 'RESOLVED' };

  return (
    <Modal title={`${inc.ref} · ${inc.category}`} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2"><Priority p={inc.priority} /><Status s={inc.status} />{inc.escalationLevel > 0 && <span className="badge bg-yellow text-ink">Escalated L{inc.escalationLevel}</span>}<span className="text-xs text-gray-500">Received {fmtTime(inc.createdAt)}</span></div>
      {msg && <div className="notice mb-2">{msg}</div>}
      <ErrorNote error={err} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 text-sm">
          <p>{inc.description}</p>
          <p className="text-gray-600">{inc.address || 'No address'}{inc.lat != null && ` · ${inc.lat.toFixed(5)}, ${inc.lng!.toFixed(5)}`}{inc.locationEstimated && ' · estimated'}</p>
          <p><strong>Owner:</strong> {inc.ownerStation?.name ?? 'Not routed'}{inc.overrideReason && <span className="text-gray-600"> · override: {inc.overrideReason}</span>}</p>

          {canRoute && ['RECEIVED', 'UNDER_TRIAGE', 'AWAITING_ACK'].includes(inc.status) && (
            <div className="rounded-md border border-gray-200 p-3">
              <div className="mb-2 font-semibold text-navy">{inc.status === 'AWAITING_ACK' ? 'Reroute' : 'Confirm routing'}</div>
              {inc.suggestedReason && <p className="mb-2 text-xs text-gray-600">System suggestion: {inc.suggestedStation?.name ?? 'none'} — {inc.suggestedReason}</p>}
              {!cands ? <p className="text-xs">Loading…</p> : !cands.length ? <p className="text-xs">No map point, or no station in scope. Set the location first.</p> : (
                <div className="flex flex-col gap-2">
                  {cands.map((c) => (
                    <div key={c.stationId} className="flex items-start gap-2 rounded border border-gray-100 p-2">
                      <div className="flex-1"><div className="font-medium">{c.name} <span className={`badge ${c.confidence === 'HIGH' ? 'bg-green text-white' : c.confidence === 'MEDIUM' ? 'bg-soft text-white' : 'bg-yellow text-ink'}`}>{c.confidence}</span></div><div className="text-xs text-gray-600">{c.reasons.join(' · ')}</div></div>
                      <button className="btn-primary" onClick={() => act(() => api(`/incidents/${id}/route`, { method: 'POST', body: { stationId: c.stationId, overrideReason: reason || undefined } }), `Routed to ${c.name}`)}>{c.stationId === inc.suggestedStationId && inc.status !== 'AWAITING_ACK' ? 'Confirm' : 'Route here'}</button>
                    </div>
                  ))}
                  <input className="input" placeholder="Reason (required to override or reroute)" value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
              )}
            </div>
          )}

          {inc.status === 'AWAITING_ACK' && me?.role !== 'AUDITOR' && (
            <button className="btn-urgent py-2" onClick={() => act(() => api(`/incidents/${id}/acknowledge`, { method: 'POST' }), 'Acknowledged')}>Acknowledge for station</button>
          )}

          {canSupervise && ['ACKNOWLEDGED', 'ASSIGNED', 'EN_ROUTE', 'ON_SCENE'].includes(inc.status) && (
            <div className="rounded-md border border-gray-200 p-3">
              <div className="mb-2 font-semibold text-navy">Assign officers</div>
              <div className="max-h-40 overflow-y-auto">
                {people.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" checked={pick.includes(p.id)} onChange={(e) => setPick(e.target.checked ? [...pick, p.id] : pick.filter((x) => x !== p.id))} />{p.rank} {p.fullName} <span className="text-xs text-gray-500">{p.orgNode.name}</span>{p.onDuty ? <span className="badge bg-green-50 text-green">on duty</span> : <span className="badge bg-gray-100 text-gray-500">off</span>}</label>
                ))}
              </div>
              <button className="btn-primary mt-2" disabled={!pick.length} onClick={() => act(async () => { const r = await api<{ warnings: string[] }>(`/incidents/${id}/assign`, { method: 'POST', body: { personnelIds: pick } }); setPick([]); if (r.warnings.length) throw new Error('Assigned with warnings: ' + r.warnings.join('; ')); }, 'Assigned')}>Assign</button>
            </div>
          )}

          {inc.assignments.length > 0 && (
            <div><div className="mb-1 font-semibold text-navy">Responders</div>
              {inc.assignments.map((a) => (
                <div key={a.id} className="flex items-center gap-2 py-0.5">{a.personnel.rank} {a.personnel.fullName}
                  <span className={`badge ${a.status === 'ACCEPTED' ? 'bg-green text-white' : a.status === 'PENDING' ? 'bg-yellow text-ink' : 'bg-gray-200 text-gray-700'}`}>{a.status.toLowerCase()}</span>
                  {a.status === 'PENDING' && me?.role !== 'AUDITOR' && (<>
                    <button className="btn-success" onClick={() => act(() => api(`/incidents/${id}/assignments/${a.id}/respond`, { method: 'POST', body: { accept: true } }), 'Accepted')}>Accept</button>
                    <button className="btn-ghost" onClick={() => { const r = prompt('Reason for declining'); if (r) void act(() => api(`/incidents/${id}/assignments/${a.id}/respond`, { method: 'POST', body: { accept: false, reason: r } }), 'Declined'); }}>Decline</button>
                  </>)}
                </div>
              ))}
              {myAssignment && null}
            </div>
          )}

          {me?.role !== 'AUDITOR' && !terminal && (
            <div className="flex flex-wrap items-center gap-2">
              {next[inc.status] && <button className="btn-primary" onClick={() => act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: next[inc.status] } }), 'Updated')}>Mark {STATUS_LABEL[next[inc.status]]}</button>}
              {inc.status === 'RESOLVED' && (<>
                <input className="input w-40" placeholder="Outcome code" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
                <button className="btn-success" disabled={!outcome} onClick={() => act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: 'CLOSED', outcomeCode: outcome } }), 'Closed')}>Close</button>
              </>)}
              <select className="input w-auto" value="" onChange={(e) => { const s = e.target.value; if (!s) return; const r = prompt(`Reason for ${STATUS_LABEL[s]}`); if (r) void act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: s, reason: r } }), 'Updated'); }}>
                <option value="">Other outcome…</option>{['DUPLICATE', 'CANCELLED', 'FALSE_REPORT', 'UNABLE_TO_RESPOND'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </div>
          )}
          {terminal && canSupervise && <button className="btn-ghost" onClick={() => { const r = prompt('Reason for reopening'); if (r) void act(() => api(`/incidents/${id}/status`, { method: 'POST', body: { status: 'ACKNOWLEDGED', reason: r } }), 'Reopened'); }}>Reopen</button>}
        </div>

        <div className="flex flex-col gap-3">
          {inc.lat != null && <MapView incidents={[inc]} height={220} />}
          <div>
            <div className="mb-1 font-semibold text-navy">Timeline</div>
            <ol className="max-h-72 overflow-y-auto border-l-2 border-gray-200 pl-3 text-xs">
              {inc.events?.map((e) => (
                <li key={e.id} className="mb-2"><span className="font-semibold">{e.type.replace(/_/g, ' ').toLowerCase()}</span> <span className="text-gray-500">{fmtTime(e.createdAt)}</span>
                  {e.data && <div className="text-gray-600">{Object.entries(e.data).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>}
                </li>
              ))}
            </ol>
            {me?.role !== 'AUDITOR' && (
              <div className="mt-2 flex gap-2"><input className="input" placeholder="Add note" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn-ghost" disabled={!note} onClick={() => act(async () => { await api(`/incidents/${id}/notes`, { method: 'POST', body: { note } }); setNote(''); }, 'Note added')}>Add</button></div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function IncidentsPage() {
  return <Suspense fallback={<div className="text-sm text-gray-500">Loading…</div>}><Board /></Suspense>;
}
