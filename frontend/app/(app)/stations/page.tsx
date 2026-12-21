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

interface Station { id: string; orgNodeId: string; officialCode: string; name: string; lat: number; lng: number; address: string | null; dutyPhone: string | null; commandPhones: string | null; commandContactLabel: string | null; operationsManagerName: string | null; operationsManagerPhone: string | null; verified: boolean; active: boolean; nodeType: string; aor: unknown; path?: string }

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
  const [contactFor, setContactFor] = useState<Station | null>(null);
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
                      {s.operationsManagerName && <div className="mt-1 truncate text-xs text-gray-500">Operations manager: {s.operationsManagerName}</div>}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.verified ? <span className="chip-green"><Icon name="check" className="h-3 w-3" />GPS verified</span> : <span className="chip-amber">Not verified</span>}
                        {s.active ? <span className="chip-green">Active</span> : <span className="chip-gray">Inactive</span>}
                        {s.aor ? <span className="chip-blue">Area set</span> : <span className="chip-gray">No area</span>}
                        {s.dutyPhone ? <a href={`tel:${s.dutyPhone}`} onClick={(e) => e.stopPropagation()} className="chip-gray hover:text-royal"><Icon name="phone" className="h-3 w-3" />{s.dutyPhone}</a> : s.commandPhones && <a href={`tel:${s.commandPhones}`} onClick={(e) => e.stopPropagation()} className="chip-gray hover:text-royal"><Icon name="phone" className="h-3 w-3" />{s.commandPhones}</a>}
                      </div>
                    </div>
                  </div>
                    {(canVerify && !s.verified) || canEdit ? (
                    <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3" onClick={(e) => e.stopPropagation()}>
                      {canVerify && !s.verified && <button className="btn-success btn-sm" onClick={async () => { try { await api(`/stations/${s.id}/verify`, { method: 'POST' }); void reload(); } catch (e) { setErr((e as Error).message); } }}>Verify GPS</button>}
                      {canEdit && <button className="btn-ghost btn-sm" onClick={() => setContactFor(s)}><Icon name="phone" className="h-3.5 w-3.5" />Edit contact</button>}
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
      {contactFor && <StationContactEditor station={contactFor} onClose={() => setContactFor(null)} onDone={() => { setContactFor(null); void reload(); }} />}
      {aorFor && <AorEditor station={aorFor} onClose={() => setAorFor(null)} onDone={() => { setAorFor(null); void reload(); }} />}
    </div>
  );
}

function CreateStation({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data: nodes } = useApi<OrgNode[]>('/hierarchy');
  const [f, setF] = useState({ parentId: '', type: 'DIVISION', name: '', officialCode: '', address: '', dutyPhone: '', operationsManagerName: '', operationsManagerPhone: '' });
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const parentTypes = f.type === 'DIVISION' ? ['AREA_COMMAND'] : f.type === 'POST' ? ['DIVISION', 'SPECIAL_FORMATION'] : ['FORCE_HQ', 'SPECIAL_FORMATION'];
  async function save() {
    setErr(null);
    try { await api('/stations', { method: 'POST', body: { ...f, lat: pt!.lat, lng: pt!.lng, address: f.address || undefined, dutyPhone: f.dutyPhone || undefined, operationsManagerName: f.operationsManagerName.trim() || undefined, operationsManagerPhone: f.operationsManagerPhone.trim() || undefined } }); onDone(); }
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
            <Field label="Operations manager name"><input className="input" value={f.operationsManagerName} onChange={(e) => setF({ ...f, operationsManagerName: e.target.value })} placeholder="Optional" /></Field>
            <Field label="Operations manager phone"><input className="input" type="tel" maxLength={40} value={f.operationsManagerPhone} onChange={(e) => setF({ ...f, operationsManagerPhone: e.target.value })} placeholder="Optional" /></Field>
          </div>
          <div><span className="label">Pin the location on the map</span><MapView pick={pt} onPick={setPt} height={400} /><p className="hint">{pt ? `${pt.lat}, ${pt.lng}` : 'No pin yet'}</p></div>
        </div>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!pt || !f.parentId || !f.name || !f.officialCode} onClick={save}>Save station</button></div>
      </div>
    </Modal>
  );
}

function StationContactEditor({ station, onClose, onDone }: { station: Station; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: station.name, officialCode: station.officialCode, dutyPhone: station.dutyPhone ?? '', address: station.address ?? '', lat: String(station.lat), lng: String(station.lng), operationsManagerName: station.operationsManagerName ?? '', operationsManagerPhone: station.operationsManagerPhone ?? '', active: station.active });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true); setErr(null);
    const lat = Number(f.lat), lng = Number(f.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { setErr('Enter valid latitude and longitude.'); setSaving(false); return; }
    try { await api(`/stations/${station.id}`, { method: 'PATCH', body: { ...f, dutyPhone: f.dutyPhone.trim(), address: f.address.trim(), operationsManagerName: f.operationsManagerName.trim(), operationsManagerPhone: f.operationsManagerPhone.trim(), lat, lng } }); onDone(); }
    catch (e) { setErr((e as Error).message); setSaving(false); }
  }
  return <Modal title="Edit station" subtitle={station.name} onClose={onClose} centered>
    <div className="stack">
      <ErrorNote error={err} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Station name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Station code"><input className="input" value={f.officialCode} onChange={(e) => setF({ ...f, officialCode: e.target.value.toUpperCase() })} /></Field>
      </div>
      <Field label="Station phone number"><input className="input" type="tel" maxLength={40} value={f.dutyPhone} onChange={(e) => setF({ ...f, dutyPhone: e.target.value })} placeholder="Leave blank to use command contact" /></Field>
      <Field label="Address"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Latitude"><input className="input" inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field>
        <Field label="Longitude"><input className="input" inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></Field>
      </div>
      <p className="-mt-2 text-xs text-gray-500">Changing coordinates clears GPS verification; verify the new pin after saving.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Operations manager name"><input className="input" value={f.operationsManagerName} onChange={(e) => setF({ ...f, operationsManagerName: e.target.value })} placeholder="Optional" /></Field>
        <Field label="Operations manager phone"><input className="input" type="tel" maxLength={40} value={f.operationsManagerPhone} onChange={(e) => setF({ ...f, operationsManagerPhone: e.target.value })} placeholder="Optional" /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Station is active</label>
      <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save contact'}</button></div>
    </div>
  </Modal>;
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
