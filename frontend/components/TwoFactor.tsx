'use client';

import { useState } from 'react';
import { Icon } from './Icon';

/** Step indicator: Scan → Enter code → Save recovery codes. */
export function Steps({ step, labels = ['Scan QR code', 'Enter code', 'Save recovery codes'] }: { step: number; labels?: string[] }) {
  return (
    <ol className="mb-6 flex items-center gap-2">
      {labels.map((l, i) => {
        const done = i < step, on = i === step;
        return (
          <li key={l} className="flex flex-1 items-center gap-2">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition ${done ? 'bg-green text-white' : on ? 'bg-royal text-white ring-4 ring-royal-50' : 'bg-gray-100 text-gray-400'}`}>
              {done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
            </span>
            <span className={`hidden text-xs font-medium sm:block ${on ? 'text-navy' : 'text-gray-400'}`}>{l}</span>
            {i < labels.length - 1 && <span className={`h-px flex-1 ${done ? 'bg-green' : 'bg-gray-200'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Six-box style one-time code input (a single input, spaced digits). */
export function CodeInput({ value, onChange, autoFocus = true }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  // No maxLength: apps show "123 456" and copy it with the space, which a 6-char limit would cut to 5 digits.
  return (
    <>
      <input className="input h-14 text-center font-mono text-2xl font-semibold tracking-[.6em] text-navy" inputMode="numeric" autoComplete="one-time-code"
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus={autoFocus} placeholder="••••••" aria-label="6-digit code" required />
      <p className="mt-1.5 text-center text-xs text-gray-500">A new code appears every 30 seconds. Wrong code? Automatic date &amp; time on your phone is recommended.</p>
    </>
  );
}

export function QrBlock({ qrDataUrl, secret, onRestart }: { qrDataUrl: string; secret: string; onRestart?: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start sm:gap-5">
      <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrDataUrl} alt="Authenticator QR code" className="h-44 w-44" />
      </div>
      <div className="flex-1 text-sm text-gray-600">
        <p className="mb-2">Open Google Authenticator, Microsoft Authenticator or a similar app and scan the code.</p>
        <p className="mb-1 text-xs text-gray-500">Can&apos;t scan? Enter this key:</p>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(secret); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="group flex w-full items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-left font-mono text-xs text-navy hover:border-royal">
          <span className="flex-1 break-all">{secret.replace(/(.{4})/g, '$1 ').trim()}</span>
          <span className="text-[11px] font-sans text-gray-500">{copied ? 'Copied' : 'Copy'}</span>
          <Icon name={copied ? 'check' : 'copy'} className={`h-4 w-4 ${copied ? 'text-green' : 'text-gray-400 group-hover:text-royal'}`} />
        </button>
        <p className="mt-2 text-xs text-gray-500">This code stays the same until you finish setup. Add it to your app once. Time-based, 6 digits.</p>
        {onRestart && <button type="button" className="mt-1 text-xs font-medium text-royal hover:underline" onClick={onRestart}>Start over with a new code</button>}
      </div>
    </div>
  );
}

/** Shows freshly issued recovery codes once, with copy / download / print and an "I've saved these" confirmation. */
export function RecoveryCodes({ codes, account, onDone, doneLabel = 'Continue' }: { codes: string[]; account?: string; onDone: () => void; doneLabel?: string }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = `NPF Emergency Response — recovery codes${account ? `\nAccount: ${account}` : ''}\nGenerated: ${new Date().toLocaleString('en-NG')}\n\nEach code works once, in place of your authenticator code.\n\n${codes.join('\n')}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = 'npf-recovery-codes.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="animate-fade-up">
      <div className="alert-warn mb-4"><Icon name="key" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /><span>Save these now. They are shown only once. Each code signs you in once if you lose your phone.</span></div>
      <div className="print-area">
        <div className="mb-2 hidden text-sm font-semibold print:block">NPF Emergency Response — recovery codes{account ? ` (${account})` : ''}</div>
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-gray-200 bg-gray-50 p-4 font-mono text-[14px] font-semibold tracking-wider text-navy">
          {codes.map((c, i) => <div key={c} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 shadow-sm"><span className="w-4 text-[11px] font-normal text-gray-400">{i + 1}</span>{c}</div>)}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-ghost" onClick={() => { void navigator.clipboard?.writeText(codes.join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn-ghost" onClick={download}><Icon name="download" className="h-4 w-4" />Download</button>
        <button type="button" className="btn-ghost" onClick={() => window.print()}><Icon name="printer" className="h-4 w-4" />Print</button>
      </div>
      <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm text-navy hover:bg-gray-50">
        <input type="checkbox" className="h-4 w-4 accent-[#0E0E80]" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I&apos;ve saved these codes somewhere safe
      </label>
      <button type="button" className="btn-primary mt-3 w-full" disabled={!saved} onClick={onDone}>{doneLabel}</button>
    </div>
  );
}
