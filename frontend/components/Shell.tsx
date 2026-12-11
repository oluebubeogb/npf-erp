'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { api, ROLE_LABEL } from '@/lib/api';
import { NAV, visibleNav, type NavItem } from '@/lib/nav';
import { Icon } from './Icon';
import { LogoBadge, Wordmark } from './Logo';
import { SearchTrigger } from './Search';
import { Avatar } from './ui';

function useCountdown(until?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!until) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [until]);
  if (!until) return null;
  const s = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const isActive = (href: string, path: string) => (href === '/' ? path === '/' : path.startsWith(href));

function NavLinks({ items, path, onNavigate, unread }: { items: NavItem[]; path: string; onNavigate?: () => void; unread: number }) {
  const groups = ['Operations', 'Organisation', 'Oversight', 'Account'] as const;
  return (
    <nav className="flex flex-col gap-5 [@media(max-height:860px)]:gap-3">
      {groups.map((g) => {
        const list = items.filter((n) => n.group === g);
        if (!list.length) return null;
        return (
          <div key={g}>
            <div className="mb-1.5 px-3 [@media(max-height:860px)]:mb-1 text-[10.5px] font-semibold uppercase tracking-[.14em] text-white/35">{g}</div>
            <div className="flex flex-col gap-0.5">
              {list.map((n) => {
                const on = isActive(n.href, path);
                return (
                  <Link key={n.href} href={n.href === '/notifications' && unread > 0 ? '/notifications?unread=1' : n.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
                    className={`group flex min-h-[42px] items-center gap-3 [@media(max-height:860px)]:min-h-[34px] rounded-xl px-2 text-[12.5px] font-medium transition duration-150 ${on ? 'bg-amber-100 text-royal shadow-sm' : 'text-white/65 hover:bg-white/[.06] hover:text-white'}`}>
                    <span className={`grid h-8 w-8 [@media(max-height:860px)]:h-7 [@media(max-height:860px)]:w-7 place-items-center rounded-lg transition ${on ? 'bg-white text-royal' : 'bg-white/[.06] text-white/45 group-hover:text-white/80'}`}><Icon name={n.icon} className="h-[17px] w-[17px]" /></span>
                    <span className="flex-1 truncate">{n.label}</span>
                    {n.href === '/notifications' && unread > 0 && <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-royal text-white' : 'bg-yellow text-ink'}`}>{unread}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarBody({ path, onNavigate, unread }: { path: string; onNavigate?: () => void; unread: number }) {
  const { me } = useAuth();
  const scroller = useRef<HTMLDivElement>(null);
  // Keep the current page's menu item in view when the menu is taller than the screen (e.g. 1366×768 laptops).
  useEffect(() => { scroller.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }); }, [path, me]);
  if (!me) return null;
  return (
    <div className="flex h-full flex-col">
      <Link href="/" onClick={onNavigate} className="flex items-center gap-3 px-5 pb-5 pt-6 [@media(max-height:860px)]:pb-3 [@media(max-height:860px)]:pt-4">
        <LogoBadge size={42} />
        <Wordmark dark />
      </Link>
      <div className="mx-5 mb-4 [@media(max-height:860px)]:mb-2 h-px bg-gradient-to-r from-white/0 via-white/15 to-white/0" />
      <div ref={scroller} className="nav-scroll flex-1 overflow-y-auto px-3 pb-4"><NavLinks items={visibleNav(me.role)} path={path} onNavigate={onNavigate} unread={unread} /></div>
      <div className="border-t border-white/10 px-5 py-4 [@media(max-height:860px)]:py-2.5 text-[11px] leading-relaxed text-white/40">
        Authorised use only. Every action is logged.
        <div className="mt-1 flex h-1 overflow-hidden rounded-full"><span className="flex-1 bg-royal" /><span className="flex-1 bg-yellow" /><span className="flex-1 bg-green" /></div>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, platform, live, liveConfigured, signOut, toasts, dismiss, reload } = useAuth();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [drawer, setDrawer] = useState(false);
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
  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => { document.getElementById('main-scroll')?.scrollTo({ top: 0 }); }, [pathname]);

  if (!me) return null;
  const nav = visibleNav(me.role);
  const bottom = nav.filter((n) => n.mobile).slice(0, 3);
  const current = NAV.find((n) => isActive(n.href, pathname));

  return (
    <div className="h-[100dvh] overflow-hidden bg-gray-50">
      {/* Desktop sidebar: fixed, never scrolls with the page */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-navy bg-[radial-gradient(120%_60%_at_0%_0%,#1B2066_0%,#13174B_55%,#0B0E30_100%)] lg:block">
        <SidebarBody path={pathname} unread={unread} />
      </aside>

      {/* Phone drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[900] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-navy-900/50 backdrop-blur-[2px] animate-fade-in" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[84vw] max-w-[320px] bg-navy shadow-pop animate-slide-in-left">
            <button className="absolute right-3 top-5 grid h-10 w-10 place-items-center rounded-xl text-white/70 hover:bg-white/10" onClick={() => setDrawer(false)} aria-label="Close menu"><Icon name="x" /></button>
            <SidebarBody path={pathname} unread={unread} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div id="main-scroll" className="thin-scroll h-full overflow-y-auto lg:pl-[264px]">
        <header className="sticky top-0 z-30 border-b border-gray-200/70 bg-white/85 backdrop-blur-md">
          <div className="flex h-16 items-center gap-3 px-4 md:px-6">
            <div className="flex min-w-0 items-center gap-3 lg:w-auto">
              <Avatar name={me.fullName} className="hidden h-10 w-10 text-sm sm:grid" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-navy">{me.fullName}</div>
                <div className="truncate text-xs text-gray-500">{ROLE_LABEL[me.role]}{current && <span className="lg:hidden"> · {current.label}</span>}</div>
              </div>
            </div>
            <div className="flex flex-1 justify-center px-2"><SearchTrigger /></div>
            <div className="flex items-center gap-1">
              {platform && me.role === 'SUPER_ADMIN' && (
                <Link href="/platform" className={`hidden h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition sm:inline-flex ${platform.mode === 'DIRECT' ? 'bg-royal-50 text-royal hover:bg-royal-100' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}
                  data-tip={platform.mode === 'DIRECT' ? 'Direct access: all zones' : 'Audited access: enter a zone to work'}>
                  <Icon name="shield" className="h-4 w-4" />{platform.mode === 'DIRECT' ? 'Direct' : 'Audited'}
                </Link>
              )}
              {/* No live socket configured (PUBLIC_API_URL unset) is a normal setup, not an error: show auto-refresh, not crossed-out wifi. */}
              <span className="icon-btn cursor-default" data-tip={live ? 'Live updates on' : liveConfigured === false ? 'Auto-refresh every 15 seconds' : 'Reconnecting… (refreshing every 15s)'} tabIndex={0} aria-label={live ? 'Live' : liveConfigured === false ? 'Auto-refresh' : 'Reconnecting'}>
                <span className="relative">
                  <Icon name={live ? 'live' : liveConfigured === false ? 'refresh' : 'offline'} className={`h-[18px] w-[18px] ${live ? 'text-green' : 'text-gray-400'}`} />
                  {live && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-live-dot rounded-full bg-green ring-2 ring-white" />}
                </span>
              </span>
              <Link href={unread > 0 ? '/notifications?unread=1' : '/notifications'} className={`icon-btn ${pathname.startsWith('/notifications') ? 'bg-amber-100 text-royal' : ''}`} data-tip={unread ? `${unread} unread alert${unread > 1 ? 's' : ''}` : 'Alerts'} aria-label="Alerts">
                <Icon name="bell" />
                {unread > 0 && <span className="absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-yellow px-1 text-[10px] font-bold leading-[18px] text-ink ring-2 ring-white animate-scale-in">{unread > 99 ? '99+' : unread}</span>}
              </Link>
              <Link href="/security" className={`icon-btn hidden sm:inline-grid ${pathname.startsWith('/security') ? 'bg-amber-100 text-royal' : ''}`} data-tip="Security & 2FA" aria-label="Security"><Icon name="lock" /></Link>
              <button className="icon-btn hidden sm:inline-grid" onClick={() => signOut()} data-tip="Sign out" data-tip-side="left" aria-label="Sign out"><Icon name="logout" /></button>
            </div>
          </div>
          {zs && (
            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[12px] md:px-6 ${zs.emergency ? 'bg-yellow text-ink' : 'bg-navy text-white'}`}>
              <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="zone" className="h-4 w-4" />{zs.emergency ? 'Emergency zone entry' : 'Zone entry'}: {zs.zoneName}</span>
              <span className="tabular-nums opacity-90"><Icon name="clock" className="mr-1 inline h-3.5 w-3.5" />{left} left</span>
              <span className="hidden truncate opacity-80 md:inline">Reason: {zs.reason || 'not yet recorded'} · all actions audited</span>
              <Link href="/platform" className="ml-auto rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25">Manage</Link>
            </div>
          )}
          {me.role === 'SUPER_ADMIN' && platform?.mode === 'AUDITED' && !zs && (
            <div className="flex items-center gap-2 bg-amber-50 px-4 py-1.5 text-xs text-amber-700 md:px-6"><Icon name="info" className="h-3.5 w-3.5" />Audited access: national view shows counts only. <Link className="font-semibold underline underline-offset-2" href="/platform#zone">Enter a zone</Link> to open records.</div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 pb-28 pt-6 md:px-8 md:pt-8 lg:pb-10">{children}</main>
        <footer className="hidden px-8 pb-6 text-center text-xs text-gray-400 lg:block">NPF Station Emergency Response Platform · Pilot</footer>
      </div>

      {/* Phone bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden" aria-label="Main">
        <div className="grid grid-cols-5">
          {[...bottom, { href: '/notifications', label: 'Alerts', icon: 'bell' }].map((n) => {
            const on = isActive(n.href, pathname);
            return (
              <Link key={n.href} href={n.href} className="flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium">
                <span className={`relative grid h-8 w-12 place-items-center rounded-full transition ${on ? 'bg-amber-100 text-royal' : 'text-gray-400'}`}>
                  <Icon name={n.icon} className="h-5 w-5" />
                  {n.href === '/notifications' && unread > 0 && <span className="absolute right-1.5 top-0 h-2 w-2 rounded-full bg-yellow ring-2 ring-white" />}
                </span>
                <span className={on ? 'text-royal' : 'text-gray-500'}>{n.label}</span>
              </Link>
            );
          })}
          <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium text-gray-500">
            <span className="grid h-8 w-12 place-items-center rounded-full text-gray-400"><Icon name="menu" className="h-5 w-5" /></span>More
          </button>
        </div>
      </nav>

      <div className="pointer-events-none fixed inset-x-3 top-3 z-[1200] flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:w-96">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto rounded-2xl p-3.5 shadow-pop animate-fade-up ${t.urgent ? 'bg-navy text-white' : 'border border-gray-200 bg-white text-navy'}`}>
            <div className="flex items-start gap-3">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${t.urgent ? 'bg-yellow text-ink' : 'bg-royal-50 text-royal'}`}><Icon name={t.urgent ? 'siren' : 'bell'} className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1"><div className={`text-sm font-semibold ${t.urgent ? 'text-yellow' : ''}`}>{t.title}</div>{t.body && <div className="text-xs opacity-80">{t.body}</div>}</div>
              <button className="opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Icon name="x" className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
