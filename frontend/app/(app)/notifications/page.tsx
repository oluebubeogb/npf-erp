'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chip, Drill, FilterChips } from '@/components/Drill';
import { Suspense } from 'react';
import { useLive } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Empty, ErrorNote, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { api, fmtAgo, fmtTime } from '@/lib/api';

interface N { id: string; type: string; title: string; body: string; data: { incidentId?: string } | null; readAt: string | null; createdAt: string }

function Inner() {
  const params = useSearchParams();
  const { data, error, reload } = useApi<N[]>('/notifications');
  useLive(reload, ['notification', 'incident.escalated']);
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }); void reload(); window.dispatchEvent(new CustomEvent('npf:live', { detail: { type: 'notification.read' } })); };
  useEffect(() => { if (params.get('readall') === '1') void readAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const unread = (data ?? []).filter((n) => !n.readAt).length;
  const router = useRouter();
  const unreadOnly = params.get('unread') === '1';
  const shown = unreadOnly ? (data ?? []).filter((n) => !n.readAt) : (data ?? []);
  const chips: Chip[] = unreadOnly ? [{ key: 'unread', label: 'Unread only', onRemove: () => router.replace('/notifications') }] : [];
  return (
    <div>
      <PageHeader title="Alerts" subtitle={unread ? <Drill href="/notifications?unread=1" title="View unread alerts">{unread} unread</Drill> : 'You are up to date'} icon="bell">
        {unread > 0 && <button className="btn-ghost" onClick={readAll}><Icon name="check" className="h-4 w-4" />Mark all read</button>}
      </PageHeader>
      <div className="stack">
        <FilterChips chips={chips} onClear={() => router.replace('/notifications')} count={data ? shown.length : undefined} noun="alert" />
        <ErrorNote error={error} />
        {!data ? <div className="card"><SkeletonRows /></div> : !shown.length ? <div className="card"><Empty icon="bell" title="No alerts yet">Escalations and assignments will appear here.</Empty></div> : (
          <div className="flex flex-col gap-3">
            {shown.map((n, i) => {
              const esc = n.type === 'escalation';
              return (
                <div key={n.id} style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }} className={`card card-hover flex items-start gap-4 !p-4 animate-fade-up ${!n.readAt ? (esc ? 'border-navy/20 ring-1 ring-amber-200' : 'border-royal/20') : 'opacity-80'}`}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${esc ? 'bg-navy text-yellow' : !n.readAt ? 'bg-amber-100 text-royal' : 'bg-gray-100 text-gray-400'}`}><Icon name={esc ? 'escalation' : 'bell'} className="h-[18px] w-[18px]" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="font-semibold text-navy">{n.title}</span>{!n.readAt && <span className="h-2 w-2 rounded-full bg-royal" />}</div>
                    <div className="text-sm text-gray-600">{n.body}</div>
                    <div className="mt-1 text-xs text-gray-400" title={fmtTime(n.createdAt)}>{fmtAgo(n.createdAt)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    {n.data?.incidentId && <Link className="btn-secondary btn-sm" href={`/incidents?id=${n.data.incidentId}`}>Open</Link>}
                    {!n.readAt && <button className="btn-quiet btn-sm" onClick={async () => { await api(`/notifications/${n.id}/read`, { method: 'POST' }); void reload(); }}>Mark read</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
export default function NotificationsPage() { return <Suspense><Inner /></Suspense>; }
