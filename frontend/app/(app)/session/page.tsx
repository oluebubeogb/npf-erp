'use client';

import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Card, ErrorNote, PageHeader, SkeletonRows, useApi } from '@/components/ui';
import { fmtAgo, fmtTime } from '@/lib/api';

interface S { id: string; deviceId: string; deviceLabel: string | null; userAgent: string | null; ip: string | null; createdAt: string; lastSeenAt: string; revokedAt: string | null; revokedReason: string | null }
const WHY: Record<string, string> = { logout: 'Signed out', new_device_login: 'Signed in elsewhere', relogin_same_device: 'Signed in again', admin_force_logout: 'Signed out by admin', refresh_token_reuse: 'Security: token reuse' };

export default function SessionPage() {
  const { signOut } = useAuth();
  const { data, error } = useApi<{ current: S | null; recent: S[] }>('/auth/sessions');
  return (
    <div>
      <PageHeader title="My device" subtitle="One active device per account" icon="device">
        <button className="btn-ghost" onClick={() => signOut()}><Icon name="logout" className="h-4 w-4" />Sign out</button>
      </PageHeader>
      <div className="stack">
        <ErrorNote error={error} />
        {data?.current && (
          <div className="card flex flex-col gap-4 bg-gradient-to-br from-navy to-navy-700 text-white sm:flex-row sm:items-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10"><Icon name="device" className="h-6 w-6 text-yellow" /></span>
            <div className="flex-1">
              <div className="flex items-center gap-2 text-lg font-semibold">{data.current.deviceLabel || 'This device'}<span className="badge bg-green text-white">Active now</span></div>
              <div className="text-sm text-white/70">Signed in {fmtTime(data.current.createdAt)} · IP {data.current.ip || '—'}</div>
            </div>
            <p className="max-w-xs text-xs text-white/60">Signing in on another device ends this session immediately.</p>
          </div>
        )}
        <Card title="Recent sessions" icon="history">
          {!data ? <SkeletonRows /> : (
            <ol className="relative ml-2 border-l border-gray-200">
              {data.recent.map((s) => (
                <li key={s.id} className="mb-5 ml-5 last:mb-0">
                  <span className={`absolute -left-[7px] mt-1.5 h-3.5 w-3.5 rounded-full ring-4 ring-white ${s.revokedAt ? 'bg-gray-300' : 'bg-green'}`} />
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-navy">{s.deviceLabel || s.deviceId.slice(0, 16)}</span>{!s.revokedAt ? <span className="chip-green">Active</span> : <span className="chip-gray">{WHY[s.revokedReason ?? ''] ?? s.revokedReason?.replace(/_/g, ' ')}</span>}</div>
                  <div className="text-xs text-gray-500">Signed in {fmtTime(s.createdAt)} · last seen {fmtAgo(s.lastSeenAt)}{s.ip && ` · ${s.ip}`}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
