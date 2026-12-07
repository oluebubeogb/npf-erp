'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { api, Role, ROLE_LABEL } from '@/lib/api';

const NAV: Array<{ href: string; label: string; roles?: Role[] }> = [
  { href: '/', label: 'Overview' },
  { href: '/incidents', label: 'Incidents', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'DISPATCHER', 'OFFICER', 'AUDITOR'] },
  { href: '/map', label: 'Map' },
  { href: '/stations', label: 'Stations' },
  { href: '/personnel', label: 'Personnel', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'DISPATCHER', 'AUDITOR'] },
  { href: '/rosters', label: 'Rosters' },
  { href: '/hierarchy', label: 'Hierarchy', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'AUDITOR'] },
  { href: '/users', label: 'Users', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'UNIT_HEAD', 'AUDITOR'] },
  { href: '/escalation', label: 'Escalation', roles: ['SUPER_ADMIN', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO', 'AUDITOR'] },
  { href: '/platform', label: 'Platform', roles: ['SUPER_ADMIN', 'AUDITOR'] },
  { href: '/audit', label: 'Audit log', roles: ['SUPER_ADMIN', 'AUDITOR', 'ZONE_ADMIN', 'COMMAND_ADMIN', 'AREA_ADMIN', 'DPO'] },
  { href: '/session', label: 'My device' },
];

function useCountdown(until?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!until) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [until]);
  if (!until) return null;
  const s = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, platform, live, signOut, toasts, dismiss, reload } = useAuth();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const zs = platform?.zoneSession;
  const left = useCountdown(zs?.expiresAt);

  useEffect(() => {
    if (!me) return;
    const load = () => api<Array<{ readAt: string | null }>>('/notifications').then((n) => setUnread(n.filter((x) => !x.readAt).length)).catch(() => undefined);
    load();
    const h = () => load();
    window.addEventListener('npf:live', h);
    return () => window.removeEventListener('npf:live', h);
  }, [me]);

  useEffect(() => { if (left === '0:00:00') void reload(); }, [left, reload]);

  if (!me) return null;
  const nav = NAV.filter((n) => !n.roles || n.roles.includes(me.role));

  return (
    <div className="flex min-h-[calc(100vh-33px)]">
      <aside className={`${open ? 'block' : 'hidden'} fixed inset-y-0 left-0 z-40 w-56 bg-navy text-white md:static md:block`}>
        <div className="border-b border-navy-700 px-4 py-4">
          <div className="text-xs font-semibold uppercase tracking-widest text-yellow">NPF</div>
          <div className="text-sm font-bold leading-tight">Station Emergency Response</div>
        </div>
        <nav className="py-2">
          {nav.map((n) => {
            const active = n.href === '/' ? pathname === '/' : pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
                className={`block border-l-4 px-4 py-2 text-sm ${active ? 'border-yellow bg-royal font-semibold' : 'border-transparent hover:bg-navy-700'}`}>
                {n.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-2">
          <button className="btn-ghost md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-navy">{me.fullName}</div>
            <div className="text-xs text-gray-500">{ROLE_LABEL[me.role]}</div>
          </div>
          {platform && (
            <span className={`badge ${platform.mode === 'DIRECT' ? 'bg-royal text-white' : 'bg-soft-100 text-navy'}`} title="Super Admin access mode">
              {platform.mode === 'DIRECT' ? 'Direct access' : 'Audited access'}
            </span>
          )}
          <span className={`badge ${live ? 'bg-green-50 text-green' : 'bg-gray-100 text-gray-500'}`}>{live ? '● Live' : '○ Polling'}</span>
          <Link href="/notifications" className="btn-ghost relative" aria-label="Notifications">
            Alerts{unread > 0 && <span className="ml-1 rounded bg-yellow px-1 text-xs font-bold text-ink">{unread}</span>}
          </Link>
          <button className="btn-ghost" onClick={() => signOut()}>Sign out</button>
        </header>

        {zs && (
          <div className={`flex flex-wrap items-center gap-3 px-4 py-2 text-sm ${zs.emergency ? 'bg-yellow text-ink' : 'bg-navy text-yellow'}`}>
            <strong>{zs.emergency ? 'EMERGENCY ZONE ENTRY' : 'ZONE ENTRY'}:</strong>
            <span>{zs.zoneName}</span>
            <span>· {left} left</span>
            <span className="truncate opacity-90">· Reason: {zs.reason || 'not yet recorded'}</span>
            <span className="opacity-80">· All actions audited</span>
            <Link href="/platform" className="ml-auto underline">Manage</Link>
          </div>
        )}
        {me.role === 'SUPER_ADMIN' && platform?.mode === 'AUDITED' && !zs && (
          <div className="bg-soft-50 px-4 py-1.5 text-xs text-navy">Audited mode: national view is anonymised. <Link className="underline" href="/platform">Enter a zone</Link> to work on records.</div>
        )}

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>

      <div className="fixed bottom-12 right-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-md p-3 shadow-lg ${t.urgent ? 'bg-navy text-yellow' : 'bg-white text-navy border border-gray-200'}`}>
            <div className="flex items-start gap-2">
              <div className="flex-1"><div className="text-sm font-semibold">{t.title}</div>{t.body && <div className="text-xs opacity-90">{t.body}</div>}</div>
              <button className="text-xs opacity-70" onClick={() => dismiss(t.id)}>✕</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
