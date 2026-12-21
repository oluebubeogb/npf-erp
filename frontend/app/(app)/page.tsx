'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useLive } from '@/components/AuthProvider';
import { Drill } from '@/components/Drill';
import { Icon } from '@/components/Icon';
import { MapView } from '@/components/MapView';
import { Card, Empty, ErrorNote, PageHeader, Priority, SkeletonRows, Stat, Status, useApi } from '@/components/ui';
import { fmtAgo } from '@/lib/api';

interface Overview {
  anonymised: boolean; mode?: string;
  zones?: Array<{ zoneId: string; name: string; openIncidents: number; openP1: number; stations: number; activeStations?: number; onDuty: number }>;
  byStatus?: Record<string, number>; openByPriority?: Record<string, number>; stations?: number; activeStations?: number; verifiedStations?: number;
  onDuty?: number; escalatedAwaiting?: number; ackSeconds?: { p50: number | null; p90: number | null; n: number };
  recent?: Array<{ id: string; ref: string; priority: string; status: string; category: string; createdAt: string; ownerStation: { name: string } | null }>;
}
const CREATORS = ['DISPATCHER', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'OFFICER', 'ZONE_ADMIN', 'SUPER_ADMIN'];
const secs = (s: number | null | undefined) => (s == null ? '—' : s < 90 ? `${Math.round(s)}s` : `${Math.round(s / 60)}m`);
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function OverviewPage() {
  const { me } = useAuth();
  const router = useRouter();
  const { data, error, reload } = useApi<Overview>('/overview');
  const st = useApi<Array<{ id: string; name: string; officialCode: string; lat: number; lng: number; verified: boolean; aor: unknown }>>(data && !data.anonymised ? '/stations' : null);
  const inc = useApi<Array<{ id: string; ref: string; lat: number | null; lng: number | null; priority: string; status: string; category: string }>>(data && !data.anonymised ? '/incidents?open=true' : null);
  useLive(() => { void reload(); void inc.reload(); });
  const first = me?.fullName.split(' ')[0];

  if (data?.anonymised) {
    return (
      <div>
        <PageHeader title="National overview" subtitle="Audited access: counts only. Enter a zone to open records." icon="overview">
          <Link href="/platform#zone" className="btn-primary"><Icon name="zone" className="h-4 w-4" />Enter a zone</Link>
        </PageHeader>
        <div className="grid-cards sm:grid-cols-2 xl:grid-cols-3">
          {data.zones?.map((z) => (
            <div key={z.zoneId} className="card card-hover">
              <div className="mb-4 flex items-center gap-3"><span className="icon-tile icon-tile-active"><Icon name="zone" /></span><div className="flex-1 font-semibold text-navy">{z.name}</div>{z.openP1 > 0 && <Link href="/platform#zone" title={`Enter ${z.name} to open its P1 incidents`} className="chip-navy transition hover:ring-2 hover:ring-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal">{z.openP1} P1</Link>}</div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <Link href="/platform#zone" title={`Enter ${z.name} to open its records`} className="rounded-xl bg-gray-50 p-2.5 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><div className="text-xl font-semibold text-navy">{z.openIncidents}</div><div className="text-[11px] text-gray-500">Open</div></Link>
                <Link href="/platform#zone" title={`Enter ${z.name} to open its records`} className="rounded-xl bg-gray-50 p-2.5 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><div className="text-xl font-semibold text-navy">{z.stations}</div><div className="text-[11px] text-gray-500">Stations</div><div className="text-[10px] text-gray-400">{z.activeStations ?? z.stations} active</div></Link>
                <Link href="/platform#zone" title={`Enter ${z.name} to open its records`} className="rounded-xl bg-gray-50 p-2.5 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><div className="text-xl font-semibold text-navy">{z.onDuty}</div><div className="text-[11px] text-gray-500">On duty</div></Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const open = data?.openByPriority ? Object.values(data.openByPriority).reduce((a, b) => a + b, 0) : 0;
  const p1 = data?.openByPriority?.P1 ?? 0, esc = data?.escalatedAwaiting ?? 0;
  return (
    <div>
      <PageHeader title={`${greet()}${first ? `, ${first}` : ''}`} subtitle={new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })}>
        {me && CREATORS.includes(me.role) && <Link href="/incidents?new=1" className="btn-urgent"><Icon name="plus" className="h-4 w-4" />New alert</Link>}
      </PageHeader>
      <div className="stack">
        <ErrorNote error={error} />
        <div className="grid-cards grid-cols-2 !gap-3 sm:!gap-5 xl:grid-cols-4 lg:!gap-6">
          <Stat compact label="Open incidents" value={data ? open : '—'} icon="siren" tone="blue" href={data ? '/incidents?status=open' : undefined} />
          <Stat compact label="Open P1 · life at risk" value={data ? p1 : '—'} icon="bolt" tone={p1 ? 'alert' : undefined} href={data ? '/incidents?status=open&priority=P1' : undefined} />
          <Stat compact label="Escalated, not acknowledged" value={data ? esc : '—'} icon="escalation" tone={esc ? 'alert' : undefined} href={data ? '/incidents?status=AWAITING_ACK&escalated=true' : undefined} />
          <Stat compact label="Officers on duty" value={data?.onDuty ?? '—'} icon="officers" tone="ok" href={data ? '/personnel?status=on_duty' : undefined} />
        </div>
        <div className="grid-cards xl:grid-cols-3">
          <Card title="Open incidents" icon="siren" className="xl:col-span-2" actions={<Link href="/incidents" className="btn-quiet btn-sm">View board<Icon name="chevronRight" className="h-3.5 w-3.5" /></Link>}>
            {!data ? <SkeletonRows rows={4} /> : !data.recent?.length ? <Empty icon="check" title="All clear">No open incidents in your area.</Empty> : (
              <div className="-mx-2 flex flex-col">
                {data.recent.map((i) => (
                  <Link key={i.id} href={`/incidents?id=${i.id}`} className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-gray-50">
                    <Priority p={i.priority} />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-navy">{i.category} <span className="font-normal text-gray-400">· {i.ref}</span></div><div className="truncate text-xs text-gray-500">{i.ownerStation?.name ?? 'Not yet routed'} · {fmtAgo(i.createdAt)}</div></div>
                    <Status s={i.status} />
                    <Icon name="chevronRight" className="h-4 w-4 text-gray-300 group-hover:text-royal" />
                  </Link>
                ))}
              </div>
            )}
          </Card>
          <div className="stack">
            <Card title="Response times · 7 days" icon="clock">
              <div className="grid grid-cols-2 gap-3">
                <Link href="/incidents?closed=1&acked=true" title="View the incidents behind the response times" className="group rounded-xl bg-gray-50 p-3 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><div className="text-[11px] text-gray-500">Median acknowledgement</div><div className="text-2xl font-semibold text-navy group-hover:text-royal">{secs(data?.ackSeconds?.p50)}</div></Link>
                <Link href="/incidents?closed=1&acked=true" title="View the incidents behind the response times" className="group rounded-xl bg-gray-50 p-3 transition hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal"><div className="text-[11px] text-gray-500">90th percentile</div><div className="text-2xl font-semibold text-navy group-hover:text-royal">{secs(data?.ackSeconds?.p90)}</div></Link>
              </div>
              <p className="mt-2 text-xs text-gray-400">From routing to station acknowledgement · {data?.ackSeconds?.n ?? 0} alerts</p>
            </Card>
            <Card title="Stations" icon="station">
              <div className="flex items-end gap-2"><Drill href="/stations" title="View all stations" className="text-3xl font-semibold text-navy">{data?.stations ?? '—'}</Drill><span className="pb-1 text-sm text-gray-500">registered</span></div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-green transition-all duration-700" style={{ width: `${data?.stations ? Math.round(((data.verifiedStations ?? 0) / data.stations) * 100) : 0}%` }} /></div>
              <p className="mt-2 text-xs text-gray-500"><Drill href="/stations" title="View stations and their status">{data?.activeStations ?? 0} active</Drill> · <Drill href="/stations?verified=true" title="View GPS-verified stations">{data?.verifiedStations ?? 0} GPS-verified</Drill> · <Drill href="/incidents?closed=1&status=CLOSED" title="View closed incidents">{data?.byStatus?.CLOSED ?? 0} closed incidents</Drill></p>
            </Card>
          </div>
        </div>
        <Card title="Live map" icon="map" actions={<Link href="/map" className="btn-quiet btn-sm">Open map<Icon name="chevronRight" className="h-3.5 w-3.5" /></Link>}>
          <MapView stations={st.data ?? []} incidents={inc.data ?? []} height={380} tools={false} onIncident={(id) => router.push(`/incidents?id=${id}`)} />
        </Card>
      </div>
    </div>
  );
}
