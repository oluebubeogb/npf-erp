'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, PageHeader } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Row { id: string; at: string; action: string; actorRole: string | null; actor: { fullName: string; email: string } | null; targetType: string | null; targetId: string | null; reason: string | null; ip: string | null; flagged: boolean; data: unknown }

export default function AuditPage() {
  const { me } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [action, setAction] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [verify, setVerify] = useState<string | null>(null);
  const load = useCallback(async (before?: string) => {
    try {
      const q = new URLSearchParams({ take: '100' });
      if (action) q.set('action', action); if (flagged) q.set('flagged', 'true'); if (before) q.set('before', before);
      const r = await api<Row[]>(`/audit?${q}`);
      setRows((x) => (before ? [...x, ...r] : r)); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [action, flagged]);
  useEffect(() => { void load(); }, [load]);
  return (
    <div>
      <PageHeader title="Audit log">
        <input className="input w-48" placeholder="Action starts with…" value={action} onChange={(e) => setAction(e.target.value)} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Flagged only</label>
        {me && ['SUPER_ADMIN', 'AUDITOR'].includes(me.role) && <button className="btn-secondary" onClick={async () => { try { const v = await api<{ ok: boolean; checked: number; brokenAt?: string }>('/audit/verify'); setVerify(v.ok ? `Chain intact (${v.checked} events)` : `Chain BROKEN at event ${v.brokenAt}`); } catch (e) { setErr((e as Error).message); } }}>Verify chain</button>}
      </PageHeader>
      <ErrorNote error={err} />{verify && <div className={verify.includes('BROKEN') ? 'alert-warn mb-2' : 'notice mb-2'}>{verify}</div>}
      <p className="mb-2 text-xs text-gray-500">Append-only. Entries cannot be edited or deleted.</p>
      <div className="card overflow-x-auto">
        <table className="table"><thead><tr><th>#</th><th>Time</th><th>Action</th><th>Actor</th><th>Target</th><th>Reason</th><th>IP</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className={r.flagged ? 'bg-yellow-50' : ''}><td className="text-xs text-gray-500">{r.id}</td><td className="whitespace-nowrap text-xs">{fmtTime(r.at)}</td>
              <td><span className="font-mono text-xs">{r.action}</span>{r.flagged && <span className="badge ml-1 bg-yellow text-ink">flag</span>}</td>
              <td className="text-xs">{r.actor ? r.actor.fullName : 'system'}{r.actorRole && <div className="text-gray-500">{r.actorRole}</div>}</td>
              <td className="text-xs">{r.targetType}{r.targetId && <div className="font-mono text-gray-500">{r.targetId.slice(0, 8)}</div>}</td>
              <td className="text-xs">{r.reason || ''}</td><td className="text-xs">{r.ip || ''}</td></tr>
          ))}</tbody></table>
        {rows.length >= 100 && <button className="btn-ghost mt-2" onClick={() => load(rows[rows.length - 1].id)}>Load more</button>}
      </div>
    </div>
  );
}
