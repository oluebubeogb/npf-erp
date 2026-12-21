'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { Empty, ErrorNote, Field, Modal, Notice, OrgNode, PageHeader, useApi } from '@/components/ui';
import { api, fmtTime } from '@/lib/api';

type Client = { id: string; name: string; clientCode: string; scopeNodeId: string; scopeName: string; active: boolean; createdAt: string; lastUsedAt: string | null };

export default function IntegrationsPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Client[]>(me?.role === 'SUPER_ADMIN' ? '/integrations/clients' : null);
  const { data: nodes } = useApi<OrgNode[]>(me?.role === 'SUPER_ADMIN' ? '/hierarchy' : null);
  const [form, setForm] = useState({ name: '', clientCode: '', scopeNodeId: '' });
  const [secret, setSecret] = useState<{ title: string; token: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await api<{ name: string; token: string }>('/integrations/clients', { method: 'POST', body: form });
      setSecret({ title: `Credential for ${r.name}`, token: r.token }); setForm({ name: '', clientCode: '', scopeNodeId: '' }); void reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function action(path: string, method: string, body?: unknown, success?: string) {
    setErr(null); setMsg(null);
    try { const r = await api<any>(path, { method, body }); if (r.token) setSecret({ title: `Rotated credential · ${r.clientCode}`, token: r.token }); else setMsg(success || 'Saved'); void reload(); }
    catch (e) { setErr((e as Error).message); }
  }

  return <div>
    <PageHeader title="Partner integrations" subtitle="Manage credentials for systems that submit incidents to NPF" icon="shield" />
    <div className="stack">
      <ErrorNote error={error || err} />{msg && <Notice tone="ok">{msg}</Notice>}
      <section className="card">
        <h2 className="mb-1 font-semibold text-navy">Register an incident source</h2>
        <p className="mb-4 text-sm text-gray-500">Each source receives one secret and is restricted to incidents under the selected command.</p>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Platform name"><input className="input" maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Partner platform" /></Field>
          <Field label="Client code"><input className="input" maxLength={40} value={form.clientCode} onChange={e => setForm({ ...form, clientCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} placeholder="PARTNER_APP" /></Field>
          <Field label="Command scope"><select className="input" value={form.scopeNodeId} onChange={e => setForm({ ...form, scopeNodeId: e.target.value })}><option value="">Select command</option>{(nodes ?? []).filter(n => n.active && ['STATE_COMMAND','FCT_COMMAND','AREA_COMMAND','ZONE','FORCE_HQ'].includes(n.type)).map(n => <option key={n.id} value={n.id}>{n.name} · {n.type.replaceAll('_', ' ')}</option>)}</select></Field>
        </div>
        <button className="btn-primary mt-4" disabled={busy || !form.name.trim() || form.clientCode.length < 2 || !form.scopeNodeId} onClick={create}><Icon name="plus" className="h-4 w-4" />Create credential</button>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold text-navy">Registered platforms</h2>
        {!data ? <div className="text-sm text-gray-500">Loading integrations…</div> : !data.length ? <Empty icon="shield" title="No partner platforms registered" /> : <div className="overflow-x-auto"><table className="table"><thead><tr><th>Platform</th><th>Command scope</th><th>Last request</th><th>Status</th><th /></tr></thead><tbody>{data.map(c => <tr key={c.id}>
          <td data-label="Platform"><div className="font-medium text-navy">{c.name}</div><div className="text-xs text-gray-500">{c.clientCode}</div></td>
          <td data-label="Command scope">{c.scopeName}</td><td data-label="Last request">{c.lastUsedAt ? fmtTime(c.lastUsedAt) : 'Never'}</td>
          <td data-label="Status">{c.active ? <span className="chip-green">Active</span> : <span className="chip-gray">Disabled</span>}</td>
          <td data-label="Actions"><div className="flex flex-wrap justify-end gap-2"><button className="btn-ghost btn-sm" onClick={() => void action(`/integrations/clients/${c.id}/rotate`, 'POST')}>Rotate secret</button><button className="btn-ghost btn-sm" onClick={() => void action(`/integrations/clients/${c.id}/active`, 'PUT', { active: !c.active }, c.active ? 'Integration disabled' : 'Integration enabled')}>{c.active ? 'Disable' : 'Enable'}</button></div></td>
        </tr>)}</tbody></table></div>}
      </section>
    </div>
    {secret && <Modal title="Copy this credential now" subtitle={secret.title} onClose={() => setSecret(null)}><Notice>This secret is shown once. Store it in the partner platform’s server-side secret manager. It cannot be viewed again.</Notice><div className="mt-4"><Field label="Bearer token"><textarea className="input min-h-24 font-mono text-xs" readOnly value={secret.token} /></Field></div><div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={() => void navigator.clipboard.writeText(secret.token)}>Copy token</button><button className="btn-primary" onClick={() => setSecret(null)}>I saved it</button></div></Modal>}
  </div>;
}
