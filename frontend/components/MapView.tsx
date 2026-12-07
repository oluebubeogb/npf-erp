'use client';

import dynamic from 'next/dynamic';
import type { MapProps } from './MapInner';

/** Leaflet needs the browser; load it client-side only. */
export const MapView = dynamic<MapProps>(() => import('./MapInner'), {
  ssr: false,
  loading: () => <div className="flex h-[420px] items-center justify-center rounded-lg bg-gray-100 text-sm text-gray-500">Loading map…</div>,
});
export type { MapStation, MapIncident } from './MapInner';
