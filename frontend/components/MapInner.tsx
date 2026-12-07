'use client';

import 'leaflet/dist/leaflet.css';
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, Tooltip, useMapEvents } from 'react-leaflet';
import { useEffect, useState } from 'react';
import { runtimeConfig, RuntimeConfig } from '@/lib/api';

export interface MapStation { id: string; name: string; officialCode: string; lat: number; lng: number; verified: boolean; aor?: unknown }
export interface MapIncident { id: string; ref: string; lat: number | null; lng: number | null; priority: string; status: string; category: string }
export interface MapProps {
  stations?: MapStation[]; incidents?: MapIncident[]; height?: number;
  pick?: { lat: number; lng: number } | null; onPick?: (p: { lat: number; lng: number }) => void;
  onIncident?: (id: string) => void;
}

function Picker({ onPick }: { onPick: (p: { lat: number; lng: number }) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }) });
  return null;
}

// Brand colours only. P1 = yellow fill on navy outline.
const INC_FILL: Record<string, string> = { P1: '#FEFE0B', P2: '#FEFE0B', P3: '#7E91FF', P4: '#7E91FF' };

export default function MapInner({ stations = [], incidents = [], height = 420, pick, onPick, onIncident }: MapProps) {
  const [cfg, setCfg] = useState<RuntimeConfig | null>(null);
  useEffect(() => { runtimeConfig().then(setCfg); }, []);
  if (!cfg) return <div style={{ height }} className="flex items-center justify-center rounded-lg bg-gray-100 text-sm text-gray-500">Loading map…</div>;
  return (
    <div style={{ height }} className="overflow-hidden rounded-lg border border-gray-200">
      <MapContainer center={cfg.mapCenter} zoom={cfg.mapZoom} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer url={cfg.tileUrl} attribution={cfg.tileAttribution} maxZoom={19} />
        {stations.filter((s) => s.aor).map((s) => (
          <GeoJSON key={'aor-' + s.id} data={s.aor as never} style={{ color: '#0E0E80', weight: 1.5, fillColor: '#7E91FF', fillOpacity: 0.12 }} />
        ))}
        {stations.map((s) => (
          <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={8} pathOptions={{ color: '#FFFFFF', weight: 2, fillColor: s.verified ? '#13174B' : '#7E91FF', fillOpacity: 1 }}>
            <Tooltip>{s.name}</Tooltip>
            <Popup><strong>{s.name}</strong><br />{s.officialCode}<br />{s.verified ? 'GPS verified' : 'GPS not verified'}</Popup>
          </CircleMarker>
        ))}
        {incidents.filter((i) => i.lat != null && i.lng != null).map((i) => {
          const done = i.status === 'RESOLVED' || i.status === 'CLOSED';
          return (
            <CircleMarker key={i.id} center={[i.lat!, i.lng!]} radius={i.priority === 'P1' ? 11 : 8}
              pathOptions={{ color: '#13174B', weight: 3, fillColor: done ? '#008042' : INC_FILL[i.priority] || '#7E91FF', fillOpacity: 1 }}
              eventHandlers={{ click: () => onIncident?.(i.id) }}>
              <Tooltip>{i.ref} · {i.priority} · {i.category}</Tooltip>
            </CircleMarker>
          );
        })}
        {pick && <CircleMarker center={[pick.lat, pick.lng]} radius={9} pathOptions={{ color: '#13174B', weight: 3, fillColor: '#008042', fillOpacity: 0.9 }} />}
        {onPick && <Picker onPick={onPick} />}
      </MapContainer>
    </div>
  );
}
