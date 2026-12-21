'use client';

import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { Combobox, ChoiceButtons } from '@/components/Combobox';
import { Chip, Drill, FilterChips, qs } from '@/components/Drill';
import { Icon } from '@/components/Icon';
import { MapView } from '@/components/MapView';
import { Empty, ErrorNote, Field, Modal, NodeSelect, OrgNode, PageHeader, SkeletonRows, TYPE_LABEL, useApi } from '@/components/ui';
import { api } from '@/lib/api';
import type { LngLat } from '@/lib/map/geo';

interface Station { id: string; orgNodeId: string; officialCode: string; sourceRecordId?: string | null; sourceDataset?: string | null; sourceImportStatus?: string | null; name: string; lat: number; lng: number; address: string | null; dutyPhone: string | null; verified: boolean; active: boolean; nodeType: string; aor: unknown; path?: string }

function ringOf(aor: unknown): LngLat[] | null {
  const g = aor as { type?: string; coordinates?: unknown } | null;
  if (!g?.coordinates) return null;
  const c = g.type === 'MultiPolygon' ? (g.coordinates as LngLat[][][])[0]?.[0] : (g.coordinates as LngLat[][])[0];
  if (!c || c.length < 4) return null;
  return c.slice(0, -1);
}

function Inner() {
  const { me } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const { data, error, reload } = useApi<Station[]>('/stations');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [aorFor, setAorFor] = useState<Station | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const sel = params.get('id');
  const canEdit = !!me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'].includes(me.role);
  const canVerify = !!me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN'].includes(me.role);
  const nodes = useApi<OrgNode[]>('/hierarchy');
  const verifiedParam = params.get('verified') || '';
  const scopeId = params.get('scope') || '';
  const setParams = (patch: Record<string, string | null>) => { const p = new URLSearchParams(params.toString()); Object.entries(patch).forEach(([k, v]) => { if (v) p.set(k, v); else p.delete(k); }); router.replace(`/stations${p.toString() ? `?${p}` : ''}`); };
  const scopePath = scopeId ? nodes.data?.find((n) => n.id === scopeId)?.path : undefined;
  const scoped = useMemo(() => (data ?? []).filter((s) => (!verifiedParam || (verifiedParam === 'true' ? s.verified : !s.verified)) && (!scopeId || (!!scopePath && !!s.path && s.path.startsWith(scopePath)))), [data, verifiedParam, scopeId, scopePath]);
  const list = useMemo(() => scoped.filter((s) => !q || `${s.name} ${s.officialCode} ${s.address ?? ''}`.toLowerCase().includes(q.toLowerCase())), [scoped, q]);
  const chips: Chip[] = [];
  if (verifiedParam) chips.push({ key: 'verified', label: verifiedParam === 'true' ? 'GPS-verified' : 'Not verified', onRemove: () => setParams({ verified: null }) });
  if (scopeId) chips.push({ key: 'scope', label: `Area: ${nodes.data?.find((n) => n.id === scopeId)?.name ?? 'selected command'}`, onRemove: () => setParams({ scope: null }) });
  const focused = data?.find((s) => s.id === sel);
  const choose = (id: string | null) => router.replace(id ? `/stations?id=${id}` : '/stations');

  return (
    <div>
      <PageHeader title="Stations" subtitle={data ? <><Drill href={`/stations${qs({ scope: scopeId })}`} title="View all stations">{scoped.length} stations</Drill> · <Drill href={`/stations${qs({ verified: 'true', scope: scopeId })}`} title="View GPS-verified stations">{scoped.filter((s) => s.verified).length} GPS-verified</Drill></> : undefined} icon="station">
        {canEdit && <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />Add station</button>}
      </PageHeader>
      <div className="stack">
        <ErrorNote error={error || err} />
        <div className="grid-cards lg:grid-cols-5">
          <div className="flex flex-col gap-3 lg:col-span-2">
            <div className="relative"><Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input pl-9" placeholder="Find a station" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <FilterChips chips={chips} onClear={() => setParams({ verified: null, scope: null })} count={data ? list.length : undefined} noun="station" />
            <div className="thin-scroll flex max-h-[640px] flex-col gap-2.5 overflow-y-auto pr-1">
              {!data && <div className="card"><SkeletonRows /></div>}
              {data && !list.length && <div className="card"><Empty icon="station" title="No stations found" /></div>}
              {list.map((s) => (
                <div key={s.id} onClick={() => choose(s.id)} className={`card card-hover cursor-pointer !p-4 ${sel === s.id ? 'ring-2 ring-inset ring-royal' : ''}`}>
                  <div className="flex items-start gap-3">
                    <span className={`icon-tile ${sel === s.id ? 'icon-tile-active' : ''}`}><Icon name="station" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-navy">{s.name}</div>
                      <div className="truncate text-xs text-gray-500">{TYPE_LABEL[s.nodeType]} · {s.officialCode}</div>
                      {s.address && <div className="mt-1 truncate text-xs text-gray-500">{s.address}</div>}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.verified ? <span className="chip-green"><Icon name="check" className="h-3 w-3" />GPS verified</span> : <span className="chip-amber">Not verified</span>}
                        {s.active ? <span className="chip-green">Active</span> : <span className="chip-gray">Inactive</span>}
                        {s.sourceRecordId && <span className="chip-amber">{s.sourceImportStatus === 'IMPORTED_ACTIVE_POSSIBLE_DUPLICATE' ? 'Possible duplicate pins' : s.sourceImportStatus === 'IMPORTED_ACTIVE_PARENT_PROVISIONAL' ? 'Provisional parent' : s.sourceImportStatus === 'IMPORTED_ACTIVE_TYPE_UNCLEAR' ? 'Facility type unconfirmed' : s.sourceImportStatus === 'IMPORTED_ACTIVE_AREA_COMMAND' ? 'Area Command point' : s.sourceDataset || 'Source dataset'} · source {s.sourceRecordId}</span>}
                        {s.aor ? <span className="chip-blue">Area set</span> : <span className="chip-gray">No area</span>}
                        {s.dutyPhone && <a href={`tel:${s.dutyPhone}`} onClick={(e) => e.stopPropagation()} className="chip-gray hover:text-royal"><Icon name="phone" className="h-3 w-3" />{s.dutyPhone}</a>}
                      </div>
                    </div>
                  </div>
                    {(canVerify && !s.verified) || canEdit ? (
                    <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3" onClick={(e) => e.stopPropagation()}>
                      {canVerify && !s.verified && <button className="btn-success btn-sm" onClick={async () => { try { await api(`/stations/${s.id}/verify`, { method: 'POST' }); void reload(); } catch (e) { setErr((e as Error).message); } }}>Verify GPS</button>}
                      {canEdit && <button className="btn-ghost btn-sm" onClick={() => setAorFor(s)}><Icon name="area" className="h-3.5 w-3.5" />Edit area</button>}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-3 lg:sticky lg:top-24 lg:self-start">
            <MapView stations={(data ?? []).filter((s) => s.active)} height={620} focus={focused?.active ? { lat: focused.lat, lng: focused.lng, zoom: 14 } : null} onStation={(id) => choose(id)} />
          </div>
        </div>
      </div>
      {creating && <CreateStation onClose={() => { setCreating(false); router.replace('/stations'); }} onDone={() => { setCreating(false); void reload(); }} />}
      {aorFor && <AorEditor station={aorFor} onClose={() => setAorFor(null)} onDone={() => { setAorFor(null); void reload(); }} />}
    </div>
  );
}

function CreateStation({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ parentId: '', type: 'DIVISION', name: '', officialCode: '', address: '', dutyPhone: '' });
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const parentTypes = f.type === 'DIVISION' ? ['AREA_COMMAND'] : f.type === 'POST' ? ['DIVISION', 'SPECIAL_FORMATION'] : ['FORCE_HQ', 'SPECIAL_FORMATION'];
  async function save() {
    setErr(null);
    try { await api('/stations', { method: 'POST', body: { ...f, lat: pt!.lat, lng: pt!.lng, address: f.address || undefined, dutyPhone: f.dutyPhone || undefined } }); onDone(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Add station" subtitle="New stations start unverified until Command confirms GPS on site" onClose={onClose} wide>
      <div className="stack">
        <ErrorNote error={err} />
        <div className="grid-cards md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <div><span className="label">Type</span><ChoiceButtons value={f.type} onChange={(v) => setF({ ...f, type: v, parentId: '' })} options={[{ value: 'DIVISION', label: 'Division' }, { value: 'POST', label: 'Police post' }, { value: 'SPECIAL_FORMATION', label: 'Special formation site' }]} /></div>
            <div><span className="label">Under</span><NodeSelect nodes={nodes ?? []} types={parentTypes} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v })} /></div>
            <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Asokoro Division" /></Field>
            <Field label="Official station code"><input className="input" value={f.officialCode} onChange={(e) => setF({ ...f, officialCode: e.target.value.toUpperCase() })} placeholder="e.g. FCT-ASOKORO-DIV" /></Field>
            <Field label="Address"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
            <Field label="Public duty phone"><input className="input" inputMode="tel" value={f.dutyPhone} onChange={(e) => setF({ ...f, dutyPhone: e.target.value })} /></Field>
          </div>
          <div><span className="label">Pin the location on the map</span><MapView pick={pt} onPick={setPt} height={400} /><p className="hint">{pt ? `${pt.lat}, ${pt.lng}` : 'No pin yet'}</p></div>
        </div>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!pt || !f.parentId || !f.name || !f.officialCode} onClick={save}>Save station</button></div>
      </div>
    </Modal>
  );
}

function AorEditor({ station, onClose, onDone }: { station: Station; onClose: () => void; onDone: () => void }) {
  const start = ringOf(station.aor);
  const [ring, setRing] = useState<LngLat[] | null>(start);
  const [adv, setAdv] = useState(false);
  const [text, setText] = useState(station.aor ? JSON.stringify(station.aor) : '');
  const [err, setErr] = useState<string | null>(null);
  async function save(aor: unknown) {
    setErr(null);
    try { await api(`/stations/${station.id}/aor`, { method: 'PUT', body: { aor } }); onDone(); } catch (e) { setErr((e as Error).message); }
  }
  const fromRing = () => (ring && ring.length >= 3 ? { type: 'Polygon', coordinates: [[...ring, ring[0]]] } : null);
  return (
    <Modal title="Area of responsibility" subtitle={station.name} onClose={onClose} wide>
      <div className="stack">
        <ErrorNote error={err} />
        <div className="notice">Choose <b>Area</b> in the map toolbar and click each corner. Click the first point or press Enter to finish. Drag the white handles to adjust. Use the approved boundary.</div>
        <MapView stations={[{ id: station.id, name: station.name, officialCode: station.officialCode, lat: station.lat, lng: station.lng, verified: station.verified, aor: null }]} initialArea={start} onArea={(r) => setRing(r.length >= 3 ? r : null)} height={420} tools />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-500">{ring ? `${ring.length} corners` : 'No area drawn'}</span>
          <button className="btn-quiet btn-sm ml-auto" onClick={() => setAdv(!adv)}>{adv ? 'Hide' : 'Paste'} GeoJSON</button>
          {!!station.aor && <button className="btn-ghost" onClick={() => save(null)}>Clear area</button>}
          <button className="btn-primary" disabled={!ring} onClick={() => save(fromRing())}>Save area</button>
        </div>
        {adv && (
          <div className="flex flex-col gap-2">
            <textarea className="input h-36 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"type":"Polygon","coordinates":[[[7.47,9.02],[7.50,9.02],[7.50,9.05],[7.47,9.02]]]}' />
            <button className="btn-ghost self-end" onClick={() => { try { void save(JSON.parse(text)); } catch { setErr('Not valid JSON'); } }}>Save pasted GeoJSON</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function StationsPage() { return <Suspense><Inner /></Suspense>; }
