'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { CodeInput, QrBlock, RecoveryCodes, Steps } from '@/components/TwoFactor';
import { Card, ErrorNote, Notice, PageHeader, Skeleton, useApi } from '@/components/ui';
import { api } from '@/lib/api';

interface Status { globallyEnabled: boolean; enabled: boolean; resetPending?: boolean; required: boolean; recoveryCodesLeft: number; recoveryCodesTotal: number }

export default function SecurityPage() {
  const { me } = useAuth();
  const { data, error, reload } = useApi<Status>('/auth/2fa');
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [regen, setRegen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [low, setLow] = useState<string | null>(null);
  useEffect(() => { const l = sessionStorage.getItem('npf_codes_low'); if (l) { setLow(l); sessionStorage.removeItem('npf_codes_low'); } }, []);

  async function run(fn: () => Promise<void>) { setBusy(true); setErr(null); setMsg(null); try { await fn(); } catch (e) { setErr((e as Error).message); setCode(''); } finally { setBusy(false); } }
  const start = (restart = false) => run(async () => { setSetup(await api(`/auth/2fa/setup${restart ? '?restart=true' : ''}`, { method: 'POST' })); setCode(''); });
  const confirm = () => run(async () => { const r = await api<{ recoveryCodes: string[] }>('/auth/2fa/confirm', { method: 'POST', body: { code } }); setCodes(r.recoveryCodes); setSetup(null); setCode(''); });
  const regenerate = () => run(async () => { const r = await api<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes', { method: 'POST', body: { code } }); setCodes(r.recoveryCodes); setRegen(false); setCode(''); });
  const finished = () => { setCodes(null); setMsg('Recovery codes saved. Old unused codes no longer work.'); void reload(); };

  const left = data?.recoveryCodesLeft ?? 0, total = data?.recoveryCodesTotal ?? 10;
  return (
    <div>
      <PageHeader title="Security" subtitle="Two-step login and recovery codes" icon="lock" />
      <div className="stack">
        <ErrorNote error={error || err} />
        {msg && <Notice tone="ok">{msg}</Notice>}
        {low && <div className="alert-warn"><Icon name="key" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />You signed in with a recovery code. Only {low} left — make new ones below.</div>}

        {codes ? (
          <Card title="Your new recovery codes" icon="key" className="mx-auto w-full max-w-xl">
            {!data?.enabled && <Steps step={2} />}
            <RecoveryCodes codes={codes} account={me?.email} onDone={finished} doneLabel="Done" />
          </Card>
        ) : !data ? (
          <div className="card space-y-3"><Skeleton className="h-5 w-40" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-10 w-48" /></div>
        ) : !data.globallyEnabled ? (
          <Card title="Two-step login" icon="shield" className="mx-auto w-full max-w-xl">
            <div className="flex flex-col items-center gap-4 py-4 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-gray-100 text-gray-500"><Icon name="lock" className="h-7 w-7" /></span>
              <div><div className="text-base font-semibold text-navy">Disabled by the system administrator</div><p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">Sign-in currently uses your password without an authenticator code. Your saved two-step setup is kept and can be used again if the system setting is turned back on.</p></div>
            </div>
          </Card>
        ) : !data.enabled ? (
          <Card title="Two-step login" icon="shield" className="mx-auto w-full max-w-xl">
            {!setup ? (
              <div className="flex flex-col items-center gap-4 py-4 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-100 text-royal"><Icon name="lock" className="h-7 w-7" /></span>
                <div><div className="text-base font-semibold text-navy">Protect your account</div><p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">After your password, you&apos;ll enter a code from an authenticator app. You also get 10 one-time recovery codes.</p></div>
                <button className="btn-primary" onClick={() => start()} disabled={busy}>Set up two-step login</button>
              </div>
            ) : (
              <>
                <Steps step={code.length === 6 ? 1 : 0} />
                <QrBlock qrDataUrl={setup.qrDataUrl} secret={setup.secret} onRestart={() => { if (window.confirm('Start over? Remove the old NPF entry from your app first. The old code will stop working.')) void start(true); }} />
                <div className="mt-5"><span className="label">Code from the app</span><CodeInput value={code} onChange={setCode} autoFocus={false} /></div>
                <div className="mt-4 flex gap-2"><button className="btn-ghost" onClick={() => setSetup(null)}>Cancel</button><button className="btn-primary flex-1" disabled={busy || code.length !== 6} onClick={confirm}>Verify and turn on</button></div>
              </>
            )}
          </Card>
        ) : (
          <div className="grid-cards lg:grid-cols-2">
            <Card title="Two-step login" icon="shield">
              <div className="flex items-center gap-4">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-green-50 text-green"><Icon name="check" className="h-6 w-6" strokeWidth={2.4} /></span>
                <div><div className="font-semibold text-navy">On</div><p className="text-sm text-gray-500">Codes from your authenticator app are required at sign-in.{data.required && ' Required for your role.'}</p></div>
              </div>
              <p className="mt-4 text-xs text-gray-500">Lost your phone? Sign in with a recovery code. No codes left? Ask a superior to reset your two-step login.</p>
            </Card>
            <Card title="Recovery codes" icon="key" actions={!regen ? <button className="btn-ghost btn-sm" onClick={() => { setRegen(true); setCode(''); }}><Icon name="refresh" className="h-3.5 w-3.5" />New codes</button> : undefined}>
              <div id="codes" className="mb-3 flex items-end justify-between"><div><div className="text-3xl font-semibold tabular-nums text-navy">{left}<span className="text-base text-gray-400"> / {total}</span></div><div className="text-xs text-gray-500">unused codes</div></div>
                {left <= 3 && <span className="chip-amber">Running low</span>}</div>
              <div className="flex gap-1">{Array.from({ length: total }).map((_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < left ? 'bg-royal' : 'bg-gray-200'}`} />)}</div>
              {regen && (
                <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-25 p-4 animate-fade-up">
                  <p className="mb-3 text-sm text-gray-600">Confirm with a code from your authenticator app. Your old codes stop working.</p>
                  <CodeInput value={code} onChange={setCode} />
                  <div className="mt-3 flex gap-2"><button className="btn-ghost" onClick={() => setRegen(false)}>Cancel</button><button className="btn-primary flex-1" disabled={busy || code.length !== 6} onClick={regenerate}>Create new codes</button></div>
                </div>
              )}
            </Card>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          <Link href="/session" className="group flex items-center gap-3 rounded-2xl border border-gray-200/80 bg-white px-4 py-3 shadow-card transition hover:border-gray-300 hover:shadow-lift">
            <span className="icon-tile h-9 w-9 shrink-0 group-hover:icon-tile-active"><Icon name="device" className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-navy">My device</span>
              <span className="block truncate text-xs text-gray-500">One device at a time. See where you&apos;re signed in.</span>
            </span>
            <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-royal" />
          </Link>
          <div className="flex items-center gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/60 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-royal"><Icon name="shield" className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-navy">Never share codes</span>
              <span className="block text-xs text-gray-600">NPF staff will never ask for your password or recovery codes.</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
