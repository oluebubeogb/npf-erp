'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { MapView } from '@/components/MapView';
import { ErrorNote, Modal, NodeSelect, OrgNode, PageHeader, TYPE_LABEL, useApi } from '@/components/ui';
import { api } from '@/lib/api';

interface Station { id: string; orgNodeId: string; officialCode: string; name: string; lat: number; lng: number; address: string | null; dutyPhone: string | null; verified: boolean; active: boolean; nodeType: string; aor: unknown }

export default function StationsPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Station[]>('/stations');
  const [creating, setCreating] = useState(false);
  const [aorFor, setAorFor] = useState<Station | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const canEdit = me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'].includes(me.role);
  const canVerify = me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN'].includes(me.role);

  return (
    <div>
      <PageHeader title="Stations">{canEdit && <button className="btn-primary" onClick={() => setCreating(true)}>Add station</button>}</PageHeader>
      <ErrorNote error={error || err} />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card overflow-x-auto lg:col-span-3">
          <table className="table">
            <thead><tr><th>Station</th><th>Type</th><th>GPS</th><th>AOR</th><th>Duty phone</th><th /></tr></thead>
            <tbody>{(data ?? []).map((s) => (
              <tr key={s.id}>
                <td><div className="font-medium text-navy">{s.name}</div><div className="text-xs text-gray-500">{s.officialCode}</div></td>
                <td>{TYPE_LABEL[s.nodeType]}</td>
                <td>{s.verified ? <span className="badge bg-green text-white">Verified</span> : <span className="badge bg-yellow text-ink">Unverified</span>}<div className="text-xs text-gray-500">{s.lat.toFixed(4)}, {s.lng.toFixed(4)}</div></td>
                <td>{s.aor ? 'Set' : '—'}</td>
                <td>{s.dutyPhone || '—'}</td>
                <td className="whitespace-nowrap">
                  {canVerify && !s.verified && <button className="btn-success mr-1" onClick={async () => { try { await api(`/stations/${s.id}/verify`, { method: 'POST' }); void reload(); } catch (e) { setErr((e as Error).message); } }}>Verify</button>}
                  {canEdit && <button className="btn-ghost" onClick={() => setAorFor(s)}>AOR</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="lg:col-span-2"><MapView stations={data ?? []} height={480} /></div>
      </div>
      {creating && <CreateStation onClose={() => setCreating(false)} onDone={() => { setCreating(false); void reload(); }} />}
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
    <Modal title="Add station" onClose={onClose} wide>
      <ErrorNote error={err} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div><label className="label">Type</label><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, parentId: '' })}><option value="DIVISION">Division</option><option value="POST">Police post</option><option value="SPECIAL_FORMATION">Special formation site</option></select></div>
          <div><label className="label">Under</label><NodeSelect nodes={nodes ?? []} types={parentTypes} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v })} /></div>
          <div><label className="label">Name</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="label">Official station code</label><input className="input" value={f.officialCode} onChange={(e) => setF({ ...f, officialCode: e.target.value.toUpperCase() })} placeholder="e.g. FCT-ASOKORO-DIV" /></div>
          <div><label className="label">Address</label><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
          <div><label className="label">Public duty phone</label><input className="input" value={f.dutyPhone} onChange={(e) => setF({ ...f, dutyPhone: e.target.value })} /></div>
          <button className="btn-primary" disabled={!pt || !f.parentId || !f.name || !f.officialCode} onClick={save}>Save station</button>
          <p className="text-xs text-gray-500">New stations start unverified. Command verifies GPS on site before dispatch eligibility.</p>
        </div>
        <div><label className="label">Pin location — click the map</label><MapView pick={pt} onPick={setPt} height={380} /><p className="mt-1 text-xs text-gray-500">{pt ? `${pt.lat}, ${pt.lng}` : 'No pin yet'}</p></div>
      </div>
    </Modal>
  );
}

function AorEditor({ station, onClose, onDone }: { station: Station; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState(station.aor ? JSON.stringify(station.aor, null, 1) : '');
  const [err, setErr] = useState<string | null>(null);
  async function save(clear = false) {
    setErr(null);
    try {
      const aor = clear ? null : JSON.parse(text);
      await api(`/stations/${station.id}/aor`, { method: 'PUT', body: { aor } }); onDone();
    } catch (e) { setErr(e instanceof SyntaxError ? 'Not valid JSON' : (e as Error).message); }
  }
  return (
    <Modal title={`Area of responsibility — ${station.name}`} onClose={onClose}>
      <ErrorNote error={err} />
      <p className="mb-2 text-xs text-gray-600">Paste a GeoJSON Polygon or MultiPolygon (lng, lat order), e.g. exported from QGIS or geojson.io. Use the approved, digitised boundary.</p>
      <textarea className="input h-56 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"type":"Polygon","coordinates":[[[7.47,9.02],[7.50,9.02],[7.50,9.05],[7.47,9.05],[7.47,9.02]]]}' />
      <div className="mt-2 flex gap-2"><button className="btn-primary" onClick={() => save()}>Save AOR</button>{!!station.aor && <button className="btn-ghost" onClick={() => save(true)}>Clear</button>}</div>
    </Modal>
  );
}
