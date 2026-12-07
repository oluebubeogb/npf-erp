'use client';

import { useRouter } from 'next/navigation';
import { useLive } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { MapView, MapIncident, MapStation } from '@/components/MapView';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';

const LEGEND = [
  { dot: 'bg-navy', label: 'Verified station' },
  { dot: 'bg-soft', label: 'Unverified station' },
  { dot: 'border-2 border-navy bg-yellow', label: 'P1 / P2 incident' },
  { dot: 'border-2 border-navy bg-soft', label: 'P3 / P4 incident' },
  { dot: 'rounded-sm bg-soft-100 ring-1 ring-soft', label: 'Area of responsibility' },
];

export default function MapPage() {
  const router = useRouter();
  const st = useApi<MapStation[]>('/stations');
  const inc = useApi<MapIncident[]>('/incidents?open=true');
  useLive(() => { void inc.reload(); }, ['incident.updated', 'incident.escalated']);
  const open = inc.data?.length ?? 0;
  return (
    <div>
      <PageHeader title="Live map" subtitle={`${st.data?.length ?? 0} stations · ${open} open incident${open === 1 ? '' : 's'}`} icon="map" />
      <div className="stack">
        <ErrorNote error={st.error || inc.error} />
        <div className="flex flex-wrap gap-2">
          {LEGEND.map((l) => <span key={l.label} className="chip-gray bg-white ring-1 ring-gray-200"><span className={`h-2.5 w-2.5 rounded-full ${l.dot}`} />{l.label}</span>)}
          <span className="ml-auto hidden items-center gap-1 text-xs text-gray-400 md:flex"><Icon name="info" className="h-3.5 w-3.5" />Tools on the left: draw, label, measure, select an area</span>
        </div>
        <MapView stations={st.data ?? []} incidents={inc.data ?? []} height="max(420px, calc(100dvh - 260px))" onIncident={(id) => router.push(`/incidents?id=${id}`)} onStation={(id) => router.push(`/stations?id=${id}`)} />
      </div>
    </div>
  );
}
