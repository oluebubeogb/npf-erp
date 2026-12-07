'use client';

import Link from 'next/link';
import { useLive } from '@/components/AuthProvider';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface N { id: string; type: string; title: string; body: string; data: { incidentId?: string } | null; readAt: string | null; createdAt: string }

export default function NotificationsPage() {
  const { data, error, reload } = useApi<N[]>('/notifications');
  useLive(reload, ['notification', 'incident.escalated']);
  return (
    <div>
      <PageHeader title="Alerts"><button className="btn-ghost" onClick={async () => { await api('/notifications/read-all', { method: 'POST' }); void reload(); }}>Mark all read</button></PageHeader>
      <ErrorNote error={error} />
      <div className="flex flex-col gap-2">
        {(data ?? []).map((n) => (
          <div key={n.id} className={`card flex items-start gap-3 ${!n.readAt ? (n.type === 'escalation' ? 'border-navy bg-navy text-yellow' : 'border-royal') : ''}`}>
            <div className="flex-1"><div className="font-semibold">{n.title}</div><div className="text-sm opacity-90">{n.body}</div><div className="text-xs opacity-70">{fmtTime(n.createdAt)}</div></div>
            {n.data?.incidentId && <Link className="btn-ghost" href={`/incidents?id=${n.data.incidentId}`}>Open</Link>}
            {!n.readAt && <button className="btn-ghost" onClick={async () => { await api(`/notifications/${n.id}/read`, { method: 'POST' }); void reload(); }}>Read</button>}
          </div>
        ))}
        {data && !data.length && <p className="text-sm text-gray-500">No alerts.</p>}
      </div>
    </div>
  );
}
