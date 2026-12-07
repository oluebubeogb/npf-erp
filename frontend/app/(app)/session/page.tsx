'use client';

import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';
import { fmtTime } from '@/lib/api';

interface S { id: string; deviceId: string; deviceLabel: string | null; userAgent: string | null; ip: string | null; createdAt: string; lastSeenAt: string; revokedAt: string | null; revokedReason: string | null }

export default function SessionPage() {
  const { signOut } = useAuth();
  const { data, error } = useApi<{ current: S | null; recent: S[] }>('/auth/sessions');
  return (
    <div>
      <PageHeader title="My device"><button className="btn-primary" onClick={() => signOut()}>Sign out</button></PageHeader>
      <ErrorNote error={error} />
      <p className="notice mb-3">One active device per account. Signing in elsewhere ends this session immediately.</p>
      {data?.current && (
        <div className="card mb-4 text-sm"><h2 className="h2 mb-2">Active now</h2>
          <div><strong>{data.current.deviceLabel || 'Device'}</strong> · signed in {fmtTime(data.current.createdAt)} · IP {data.current.ip || '—'}</div>
          <div className="font-mono text-xs text-gray-500">{data.current.deviceId}</div></div>
      )}
      <div className="card overflow-x-auto"><h2 className="h2 mb-2">Recent sessions</h2>
        <table className="table"><thead><tr><th>Device</th><th>Signed in</th><th>Last seen</th><th>Ended</th><th>Why</th></tr></thead>
          <tbody>{(data?.recent ?? []).map((s) => (
            <tr key={s.id}><td>{s.deviceLabel || s.deviceId.slice(0, 16)}</td><td>{fmtTime(s.createdAt)}</td><td>{fmtTime(s.lastSeenAt)}</td><td>{s.revokedAt ? fmtTime(s.revokedAt) : <span className="badge bg-green text-white">Active</span>}</td><td className="text-xs">{s.revokedReason?.replace(/_/g, ' ') || ''}</td></tr>
          ))}</tbody></table></div>
    </div>
  );
}
