'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, deviceId, deviceLabel, setAccessToken } from '@/lib/api';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { CodeInput, QrBlock, RecoveryCodes, Steps } from '@/components/TwoFactor';

type Step = 'password' | 'totp' | 'recovery' | 'enrol' | 'codes';
interface LoginRes { status: string; accessToken?: string; enrolToken?: string; recoveryCodes?: string[]; recoveryCodesLeft?: number }

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [code, setCode] = useState('');
  const [rc, setRc] = useState('');
  const [enrolToken, setEnrolToken] = useState('');
  const [qr, setQr] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const r = sessionStorage.getItem('npf_signout_reason');
    if (r) { setInfo(r); sessionStorage.removeItem('npf_signout_reason'); }
  }, []);

  const done = (r: LoginRes) => {
    setAccessToken(r.accessToken!);
    if (r.recoveryCodesLeft != null && r.recoveryCodesLeft <= 3) sessionStorage.setItem('npf_codes_low', String(r.recoveryCodesLeft));
    router.replace(r.recoveryCodesLeft != null && r.recoveryCodesLeft <= 3 ? '/security' : '/');
  };

  async function restart() {
    setBusy(true); setError(null);
    try { setQr(await api<{ qrDataUrl: string; secret: string }>('/auth/totp/enrol', { method: 'POST', body: { enrolToken, restart: true } })); setCode(''); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      if (step === 'enrol') {
        const r = await api<LoginRes>('/auth/totp/activate', { method: 'POST', body: { enrolToken, code } });
        setAccessToken(r.accessToken!);
        if (r.recoveryCodes?.length) { setCodes(r.recoveryCodes); setStep('codes'); } else router.replace('/');
        return;
      }
      const r = await api<LoginRes>('/auth/login', {
        method: 'POST', body: { email, password, deviceId: deviceId(), deviceLabel: deviceLabel(), ...(step === 'totp' ? { totp: code } : {}), ...(step === 'recovery' ? { recoveryCode: rc } : {}) },
      });
      if (r.status === 'OK' && r.accessToken) { done(r); return; }
      if (r.status === 'TOTP_REQUIRED') { setStep('totp'); setCode(''); }
      if (r.status === 'ENROL_REQUIRED' && r.enrolToken) {
        setEnrolToken(r.enrolToken);
        const q = await api<{ qrDataUrl: string; secret: string }>('/auth/totp/enrol', { method: 'POST', body: { enrolToken: r.enrolToken } });
        setQr(q); setStep('enrol'); setCode('');
      }
    } catch (err) {
      const e2 = err as ApiError;
      setError(e2.status === 429 ? 'Too many attempts. Wait a minute.' : e2.message);
      if (step === 'totp' || step === 'enrol') setCode('');
    } finally { setBusy(false); }
  }

  const title = step === 'password' ? 'Sign in' : step === 'totp' ? 'Two-step check' : step === 'recovery' ? 'Use a recovery code' : step === 'enrol' ? 'Set up two-step login' : 'Save your recovery codes';

  return (
    <div className="flex min-h-[100dvh] bg-gray-50">
      <aside className="relative hidden w-[44%] max-w-[620px] flex-col justify-between overflow-hidden bg-navy p-12 text-white lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_10%_0%,#20266B_0%,transparent_60%),radial-gradient(70%_60%_at_100%_100%,#0E0E80_0%,transparent_60%)]" />
        <div className="relative animate-fade-up">
          <div className="mb-8 inline-flex flex-col items-center">
            <Logo size={112} className="drop-shadow-[0_8px_24px_rgba(0,0,0,.35)]" />
            <div className="mt-4 whitespace-nowrap pl-[.2em] text-center text-[13px] font-semibold uppercase tracking-[.2em] text-yellow">Nigeria Police Force</div>
          </div>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Station Emergency<br />Response Platform</h1>
          <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white/65">Every alert routed to the right station, acknowledged in time, and escalated up the chain of command when it is not.</p>
        </div>
        <div className="relative">
          <div className="mb-4 flex h-1.5 w-40 overflow-hidden rounded-full"><span className="flex-1 bg-royal" /><span className="flex-1 bg-yellow" /><span className="flex-1 bg-green" /></div>
          <p className="text-xs text-white/45">Authorised use only. All activity is logged.</p>
        </div>
      </aside>

      <main className="flex flex-1 items-center justify-center p-5 sm:p-10">
        <div className={`w-full ${step === 'enrol' || step === 'codes' ? 'max-w-lg' : 'max-w-sm'} animate-fade-up`}>
          <div className="mb-6 flex flex-col items-center lg:hidden"><Logo size={72} /><div className="mt-3.5 pl-[.18em] text-[11px] font-semibold uppercase tracking-[.18em] text-royal">Nigeria Police Force</div></div>
          <h2 className="text-2xl font-semibold tracking-tight text-navy">{title}</h2>
          <p className="mb-6 mt-1 text-sm text-gray-500">
            {step === 'password' && 'Use your official account.'}
            {step === 'totp' && 'Enter the 6-digit code from your authenticator app.'}
            {step === 'recovery' && 'Enter one of the codes you saved when you set up two-step login.'}
            {step === 'enrol' && 'Your role needs two-step login. It takes a minute.'}
            {step === 'codes' && 'Use one if you ever lose your phone.'}
          </p>

          {info && <div className="notice mb-4"><Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />{info}</div>}
          {error && <div className="alert-warn mb-4 animate-fade-in" role="alert"><Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />{error}</div>}

          {step === 'codes' ? (
            <div className="card"><Steps step={2} /><RecoveryCodes codes={codes} account={email} onDone={() => router.replace('/')} doneLabel="Go to dashboard" /></div>
          ) : (
            <form onSubmit={submit} className={step === 'enrol' ? 'card' : ''}>
              {step === 'password' && (<div className="flex flex-col gap-4">
                <label className="block"><span className="label">Email</span>
                  <input className="input h-12" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="office.npf@beuden.com.ng" required autoFocus /></label>
                <label className="block"><span className="label">Password</span>
                  <span className="relative block">
                    <input className="input h-12 pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                    <button type="button" className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:text-royal" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" className="h-4 w-4" /></button>
                  </span></label>
              </div>)}

              {step === 'totp' && <CodeInput value={code} onChange={setCode} />}
              {step === 'recovery' && <input className="input h-14 text-center font-mono text-xl font-semibold uppercase tracking-[.3em] text-navy" value={rc} onChange={(e) => setRc(e.target.value.toUpperCase().slice(0, 9))} placeholder="XXXX-XXXX" autoFocus required aria-label="Recovery code" />}

              {step === 'enrol' && qr && (<>
                <Steps step={code.length === 6 ? 1 : 0} />
                <QrBlock qrDataUrl={qr.qrDataUrl} secret={qr.secret} onRestart={() => { if (window.confirm('Start over? Remove the old NPF entry from your app first. The old code will stop working.')) void restart(); }} />
                <div className="mt-5"><span className="label">Code from the app</span><CodeInput value={code} onChange={setCode} autoFocus={false} /></div>
              </>)}

              <button className="btn-primary mt-5 h-12 w-full text-[14px]" disabled={busy}>
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : step === 'password' ? 'Sign in' : 'Verify'}
              </button>
              {step === 'totp' && <button type="button" className="btn-quiet mt-2 w-full" onClick={() => { setStep('recovery'); setError(null); }}><Icon name="key" className="h-4 w-4" />Lost your phone? Use a recovery code</button>}
              {step === 'recovery' && <button type="button" className="btn-quiet mt-2 w-full" onClick={() => { setStep('totp'); setError(null); }}>Use authenticator code instead</button>}
              {step !== 'password' && <button type="button" className="btn-quiet mt-1 w-full" onClick={() => { setStep('password'); setError(null); setCode(''); setRc(''); }}>Back</button>}
            </form>
          )}
          <p className="mt-8 flex items-start gap-2 text-xs leading-relaxed text-gray-500"><Icon name="device" className="mt-0.5 h-4 w-4 shrink-0" />One active device per account. Signing in here signs out your other device.</p>
        </div>
      </main>
    </div>
  );
}
