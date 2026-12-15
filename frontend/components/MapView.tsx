'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { runtimeConfig, type RuntimeConfig } from '@/lib/api';
import type { MapProps } from './map/CisMap';

const MapLibreView = dynamic<MapProps>(() => import('./map/CisMap').then((m) => m.MapLibreMap), {
  ssr: false,
  loading: () => <div className="skeleton h-[420px] w-full rounded-2xl" />,
});
const GoogleView = dynamic<{ props: MapProps; config: RuntimeConfig }>(() => import('./map/GoogleMap'), {
  ssr: false,
  loading: () => <div className="skeleton h-[420px] w-full rounded-2xl" />,
});

export function MapView(props: MapProps) {
  const [cfg, setCfg] = useState<RuntimeConfig | null>(null);
  useEffect(() => { runtimeConfig().then(setCfg).catch(() => setCfg({ wsUrl: '', styleUrl: '', tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', mapCenter: [9.0579, 7.4951], mapZoom: 12, mapProvider: 'maplibre' })); }, []);
  if (!cfg) return <div className="skeleton w-full rounded-2xl" style={{ height: props.height ?? 420 }} />;
  return cfg.mapProvider === 'google' && cfg.googleMapsApiKey
    ? <GoogleView props={props} config={cfg} />
    : <MapLibreView {...props} />;
}
export type { MapStation, MapIncident, MapProps } from './map/CisMap';
