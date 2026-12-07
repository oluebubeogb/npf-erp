'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, deviceId, deviceLabel, setAccessToken } from '@/lib/api';

type Step = 'password' | 'totp' | 'enrol';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [enrolToken, setEnrolToken] = useState('');
  const [qr, setQr] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const r = sessionStorage.getItem('npf_signout_reason');
    if (r) { setInfo(r); sessionStorage.removeItem('npf_signout_reason'); }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      if (step === 'enrol') {
        const r = await api<{ status: string; accessToken: string }>('/auth/totp/activate', { method: 'POST', body: { enrolToken, code } });
        setAccessToken(r.accessToken); router.replace('/'); return;
      }
      const r = await api<{ status: string; accessToken?: string; enrolToken?: string }>('/auth/login', {
        method: 'POST', body: { email, password, deviceId: deviceId(), deviceLabel: deviceLabel(), ...(step === 'totp' ? { totp: code } : {}) },
      });
      if (r.status === 'OK' && r.accessToken) { setAccessToken(r.accessToken); router.replace('/'); return; }
      if (r.status === 'TOTP_REQUIRED') { setStep('totp'); setCode(''); }
      if (r.status === 'ENROL_REQUIRED' && r.enrolToken) {
        setEnrolToken(r.enrolToken);
        const q = await api<{ qrDataUrl: string; secret: string }>('/auth/totp/enrol', { method: 'POST', body: { enrolToken: r.enrolToken } });
        setQr(q); setStep('enrol'); setCode('');
      }
    } catch (err) {
      const e2 = err as ApiError;
      setError(e2.status === 429 ? 'Too many attempts. Wait a minute.' : e2.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-[calc(100vh-33px)] items-center justify-center bg-navy p-4">
      <div className="w-full max-w-sm">
        <div className="mb-0 flex h-2 overflow-hidden rounded-t-lg">
          <div className="flex-1 bg-royal" /><div className="flex-1 bg-yellow" /><div className="flex-1 bg-green" />
        </div>
        <form onSubmit={submit} className="rounded-b-lg bg-white p-6 shadow-xl">
          <div className="mb-1 text-xs font-bold uppercase tracking-widest text-royal">Nigeria Police Force</div>
          <h1 className="mb-4 text-lg font-bold text-navy">Station Emergency Response</h1>
          {info && <div className="notice mb-3">{info}</div>}
          {error && <div className="alert-warn mb-3" role="alert">{error}</div>}

          {step === 'password' && (<>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" className="input mb-3" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label className="label" htmlFor="pw">Password</label>
            <input id="pw" className="input mb-4" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </>)}

          {step === 'totp' && (<>
            <p className="mb-3 text-sm text-gray-600">Enter the 6-digit code from your authenticator app.</p>
            <input className="input mb-4 text-center text-lg tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
          </>)}

          {step === 'enrol' && qr && (<>
            <p className="mb-2 text-sm text-gray-600">Two-step login is required for your role. Scan with Google Authenticator, Microsoft Authenticator or similar, then enter the code.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.qrDataUrl} alt="Authenticator QR code" className="mx-auto mb-2 h-44 w-44" />
            <p className="mb-3 break-all text-center font-mono text-xs text-gray-500">{qr.secret}</p>
            <input className="input mb-4 text-center text-lg tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
          </>)}

          <button className="btn-primary w-full py-2" disabled={busy}>{busy ? 'Checking…' : step === 'password' ? 'Sign in' : 'Verify'}</button>
          {step !== 'password' && <button type="button" className="btn-ghost mt-2 w-full" onClick={() => { setStep('password'); setError(null); }}>Back</button>}
          <p className="mt-4 text-xs text-gray-500">One active device per account. Signing in here signs out your other device. Authorised use only; all activity is logged.</p>
        </form>
      </div>
    </div>
  );
}
