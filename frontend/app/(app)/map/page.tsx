'use client';

import { useRouter } from 'next/navigation';
import { useLive } from '@/components/AuthProvider';
import { MapView, MapIncident, MapStation } from '@/components/MapView';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';

export default function MapPage() {
  const router = useRouter();
  const st = useApi<MapStation[]>('/stations');
  const inc = useApi<MapIncident[]>('/incidents?open=true');
  useLive(() => { void inc.reload(); }, ['incident.updated', 'incident.escalated']);
  return (
    <div>
      <PageHeader title="Map" />
      <ErrorNote error={st.error || inc.error} />
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-gray-600">
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full bg-navy align-middle" />Station (verified)</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full bg-soft align-middle" />Station (not verified)</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-navy bg-yellow align-middle" />P1/P2 incident</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-navy bg-soft align-middle" />P3/P4 incident</span>
        <span><span className="mr-1 inline-block h-3 w-3 bg-soft-100 align-middle" />Area of responsibility</span>
      </div>
      <MapView stations={st.data ?? []} incidents={inc.data ?? []} height={620} onIncident={(id) => router.push(`/incidents?id=${id}`)} />
    </div>
  );
}
