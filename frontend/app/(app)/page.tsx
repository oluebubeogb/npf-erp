'use client';

import Link from 'next/link';
import { useAuth, useLive } from '@/components/AuthProvider';
import { ErrorNote, PageHeader, Priority, Status, useApi } from '@/components/ui';
import { fmtAgo } from '@/lib/api';

interface Overview {
  anonymised: boolean; mode?: string;
  zones?: Array<{ zoneId: string; name: string; openIncidents: number; openP1: number; stations: number; onDuty: number }>;
  byStatus?: Record<string, number>; openByPriority?: Record<string, number>; stations?: number; verifiedStations?: number;
  onDuty?: number; escalatedAwaiting?: number; ackSeconds?: { p50: number | null; p90: number | null; n: number };
  recent?: Array<{ id: string; ref: string; priority: string; status: string; category: string; createdAt: string; ownerStation: { name: string } | null }>;
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'urgent' | 'ok' | 'navy' }) {
  const cls = tone === 'urgent' ? 'bg-navy text-yellow' : tone === 'ok' ? 'bg-green text-white' : tone === 'navy' ? 'bg-royal text-white' : 'bg-white text-navy border border-gray-200';
  return <div className={`rounded-lg p-4 ${cls}`}><div className="text-xs font-semibold uppercase opacity-80">{label}</div><div className="mt-1 text-2xl font-bold">{value}</div></div>;
}

export default function OverviewPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Overview>('/overview');
  useLive(reload);

  if (data?.anonymised) {
    return (
      <div>
        <PageHeader title="National overview (anonymised)" />
        <p className="notice mb-4">Audited access mode. Only counts are shown. Enter a zone from <Link className="underline" href="/platform">Platform</Link> to open records.</p>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Zone</th><th>Open incidents</th><th>Open P1</th><th>Stations</th><th>On duty</th></tr></thead>
            <tbody>{data.zones?.map((z) => (
              <tr key={z.zoneId}><td className="font-medium">{z.name}</td><td>{z.openIncidents}</td><td>{z.openP1 > 0 ? <span className="badge bg-navy text-yellow">{z.openP1}</span> : 0}</td><td>{z.stations}</td><td>{z.onDuty}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    );
  }

  const open = data?.openByPriority ? Object.values(data.openByPriority).reduce((a, b) => a + b, 0) : 0;
  return (
    <div>
      <PageHeader title="Overview">{me && ['DISPATCHER', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'OFFICER', 'ZONE_ADMIN', 'SUPER_ADMIN'].includes(me.role) && <Link href="/incidents?new=1" className="btn-urgent">New alert</Link>}</PageHeader>
      <ErrorNote error={error} />
      {data && (<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Open incidents" value={open} tone="navy" />
          <Stat label="Open P1" value={data.openByPriority?.P1 ?? 0} tone={(data.openByPriority?.P1 ?? 0) > 0 ? 'urgent' : undefined} />
          <Stat label="Escalated, no ack" value={data.escalatedAwaiting ?? 0} tone={(data.escalatedAwaiting ?? 0) > 0 ? 'urgent' : undefined} />
          <Stat label="On duty now" value={data.onDuty ?? 0} tone="ok" />
          <Stat label="Stations (verified)" value={`${data.stations ?? 0} (${data.verifiedStations ?? 0})`} />
          <Stat label="Ack time p50 (7d)" value={data.ackSeconds?.p50 != null ? `${Math.round(data.ackSeconds.p50)}s` : '—'} />
          <Stat label="Ack time p90 (7d)" value={data.ackSeconds?.p90 != null ? `${Math.round(data.ackSeconds.p90)}s` : '—'} />
          <Stat label="Closed (all time)" value={data.byStatus?.CLOSED ?? 0} />
        </div>
        <div className="card mt-4">
          <h2 className="h2 mb-2">Open incidents</h2>
          {!data.recent?.length ? <p className="text-sm text-gray-500">No open incidents.</p> : (
            <table className="table">
              <thead><tr><th>Ref</th><th>Priority</th><th>Category</th><th>Status</th><th>Station</th><th>Received</th></tr></thead>
              <tbody>{data.recent.map((i) => (
                <tr key={i.id}><td><Link className="font-medium text-royal underline" href={`/incidents?id=${i.id}`}>{i.ref}</Link></td><td><Priority p={i.priority} /></td><td>{i.category}</td><td><Status s={i.status} /></td><td>{i.ownerStation?.name ?? '—'}</td><td>{fmtAgo(i.createdAt)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </>)}
    </div>
  );
}
