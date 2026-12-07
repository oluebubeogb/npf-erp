'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorNote, PageHeader, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

interface Rule { priority: string; level: number; afterSeconds: number; target: string; active: boolean; version?: number; updatedAt?: string }
const TARGETS = ['STATION', 'AREA_COMMAND', 'STATE_COMMAND', 'ZONE', 'FORCE_HQ'];

export default function EscalationPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Rule[]>('/escalation/rules');
  const [rules, setRules] = useState<Rule[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (data) setRules(data.filter((r) => r.active)); }, [data]);
  const canEdit = me && ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN'].includes(me.role);
  const set = (i: number, p: Partial<Rule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const add = (priority: string) => { const lv = rules.filter((r) => r.priority === priority); const last = lv[lv.length - 1]; setRules([...rules, { priority, level: lv.length + 1, afterSeconds: (last?.afterSeconds ?? 0) + 120, target: 'AREA_COMMAND', active: true }]); };
  const removeLast = (priority: string) => { const lv = rules.filter((r) => r.priority === priority); if (lv.length) setRules(rules.filter((r) => r !== lv[lv.length - 1])); };
  async function save() {
    setErr(null); setMsg(null);
    try { await api('/escalation/rules', { method: 'PUT', body: { rules: rules.map(({ priority, level, afterSeconds, target }) => ({ priority, level, afterSeconds, target, active: true })) } }); setMsg('Saved. New timers apply to incidents routed from now.'); void reload(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <div>
      <PageHeader title="Escalation timers">{canEdit && <button className="btn-primary" onClick={save}>Save</button>}</PageHeader>
      <p className="notice mb-3">Timers count from routing. If the station has not acknowledged by a level&apos;s time, the alert escalates to that level. Defaults are pilot assumptions, not approved NPF standards.</p>
      <ErrorNote error={error || err} />{msg && <div className="notice mb-2">{msg}</div>}
      <div className="grid gap-4 md:grid-cols-2">
        {['P1', 'P2', 'P3', 'P4'].map((p) => (
          <div key={p} className="card">
            <div className="mb-2 flex items-center gap-2"><h2 className="h2 flex-1">{p}</h2>{canEdit && <><button className="btn-ghost" onClick={() => add(p)}>+ Level</button><button className="btn-ghost" onClick={() => removeLast(p)}>− Level</button></>}</div>
            <table className="table"><thead><tr><th>Level</th><th>After (s)</th><th>Escalate to</th><th>Version</th></tr></thead>
              <tbody>{rules.map((r, i) => r.priority !== p ? null : (
                <tr key={i}><td>L{r.level}</td>
                  <td><input type="number" className="input w-24" disabled={!canEdit} value={r.afterSeconds} onChange={(e) => set(i, { afterSeconds: parseInt(e.target.value, 10) || 0 })} /></td>
                  <td><select className="input" disabled={!canEdit} value={r.target} onChange={(e) => set(i, { target: e.target.value })}>{TARGETS.map((t) => <option key={t} value={t}>{t.replace('_', ' ').toLowerCase()}</option>)}</select></td>
                  <td className="text-xs text-gray-500">{r.version ? `v${r.version} · ${fmtTime(r.updatedAt)}` : 'new'}</td></tr>
              ))}</tbody></table>
          </div>
        ))}
      </div>
    </div>
  );
}
