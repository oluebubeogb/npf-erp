'use client';

import dynamic from 'next/dynamic';
import type { MapProps } from './map/CisMap';

/** CisTech Map (MapLibre) — browser only. */
export const MapView = dynamic<MapProps>(() => import('./map/CisMap'), {
  ssr: false,
  loading: () => <div className="skeleton h-[420px] w-full rounded-2xl" />,
});
export type { MapStation, MapIncident, MapProps } from './map/CisMap';
