'use client';

import Link from 'next/link';
import { Drill } from '@/components/Drill';

import { useRouter } from 'next/navigation';
import { useLive } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { MapView, MapIncident, MapStation } from '@/components/MapView';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';

const LEGEND: Array<{ dot: string; label: string; key: 'v' | 'u' | 'p12' | 'p34' | null; href?: string }> = [
  { dot: 'bg-navy', label: 'Verified station', key: 'v', href: '/stations?verified=true' },
  { dot: 'bg-soft', label: 'Unverified station', key: 'u', href: '/stations?verified=false' },
  { dot: 'border-2 border-navy bg-yellow', label: 'P1 / P2 incident', key: 'p12', href: '/incidents?status=open&priority=P1,P2' },
  { dot: 'border-2 border-navy bg-soft', label: 'P3 / P4 incident', key: 'p34', href: '/incidents?status=open&priority=P3,P4' },
  { dot: 'rounded-sm bg-soft-100 ring-1 ring-soft', label: 'Area of responsibility', key: null },
];

export default function MapPage() {
  const router = useRouter();
  const st = useApi<MapStation[]>('/stations');
  const inc = useApi<MapIncident[]>('/incidents?open=true');
  useLive(() => { void inc.reload(); }, ['incident.updated', 'incident.escalated']);
  const open = inc.data?.length ?? 0;
  const activeStations = (st.data ?? []).filter((x) => x.active !== false);
  const counts = {
    v: activeStations.filter((x) => x.verified).length, u: activeStations.filter((x) => !x.verified).length,
    p12: (inc.data ?? []).filter((x) => x.priority === 'P1' || x.priority === 'P2').length, p34: (inc.data ?? []).filter((x) => x.priority === 'P3' || x.priority === 'P4').length,
  };
  return (
    <div>
      <PageHeader title="Live map" subtitle={<><Drill href="/stations" title="View all stations">{activeStations.length} active stations</Drill> · <Drill href="/incidents?status=open" title="View open incidents">{open} open incident{open === 1 ? '' : 's'}</Drill></>} icon="map" />
      <div className="stack">
        <ErrorNote error={st.error || inc.error} />
        <div className="flex flex-wrap gap-2">
          {LEGEND.map((l) => l.href ? (
            <Link key={l.label} href={l.href} title={`View ${l.label.toLowerCase()} records`} className="chip-gray bg-white ring-1 ring-gray-200 transition hover:bg-amber-50 hover:text-royal hover:ring-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal">
              <span className={`h-2.5 w-2.5 rounded-full ${l.dot}`} />{l.label}{l.key && <span className="rounded-full bg-gray-100 px-1.5 text-[11px] font-semibold tabular-nums text-navy">{counts[l.key]}</span>}
            </Link>
          ) : <span key={l.label} className="chip-gray bg-white ring-1 ring-gray-200"><span className={`h-2.5 w-2.5 rounded-full ${l.dot}`} />{l.label}</span>)}
          <span className="ml-auto hidden items-center gap-1 text-xs text-gray-400 md:flex"><Icon name="info" className="h-3.5 w-3.5" />Tools on the left: draw, label, measure, select an area</span>
        </div>
        <MapView stations={activeStations} incidents={inc.data ?? []} height="max(420px, calc(100dvh - 260px))" onIncident={(id) => router.push(`/incidents?id=${id}`)} onStation={(id) => router.push(`/stations?id=${id}`)} />
      </div>
    </div>
  );
}
