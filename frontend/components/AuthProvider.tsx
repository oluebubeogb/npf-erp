'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, deviceId, getAccessToken, refreshSession, Role, runtimeConfig, setAccessToken, setSignedOutHandler } from '@/lib/api';

export interface Me { id: string; email: string; fullName: string; role: Role; scopeNodeId: string; scopePath: string; sessionId: string; deviceId: string }
export interface ZoneSession { id: string; zoneName: string; zoneNodeId: string; expiresAt: string; reason: string | null; emergency: boolean }
export interface PlatformState { mode: 'DIRECT' | 'AUDITED'; zoneSessionMinutes: number; zoneSession: ZoneSession | null }
export interface Toast { id: number; title: string; body?: string; urgent?: boolean }

interface Ctx {
  me: Me | null; platform: PlatformState | null; loading: boolean; live: boolean;
  /** false when PUBLIC_API_URL is not set: no live socket by design, pages auto-refresh every 15s instead. */
  liveConfigured: boolean | null;
  reload: () => Promise<void>; signOut: (reason?: string) => Promise<void>;
  toasts: Toast[]; dismiss: (id: number) => void; notice: string | null;
}
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

/** Dispatched on window when the server reports a change; pages refetch on it. */
export const LIVE_EVENT = 'npf:live';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [platform, setPlatform] = useState<PlatformState | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [liveConfigured, setLiveConfigured] = useState<boolean | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const sock = useRef<WebSocket | null>(null);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-4), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.urgent ? 15000 : 7000);
  }, []);

  const goLogin = useCallback((reason?: string) => {
    setAccessToken(null); setMe(null); setPlatform(null);
    sock.current?.close(); sock.current = null;
    if (reason) sessionStorage.setItem('npf_signout_reason', reason);
    router.replace('/login');
  }, [router]);

  const reload = useCallback(async () => {
    const r = await api<{ user: Me; platform: PlatformState }>('/auth/me');
    setMe(r.user); setPlatform(r.platform);
  }, []);

  useEffect(() => { setSignedOutHandler(goLogin); }, [goLogin]);

  // bootstrap: silent refresh via httpOnly cookie
  useEffect(() => {
    (async () => {
      if (!getAccessToken()) {
        const ok = await refreshSession();
        if (!ok) { setLoading(false); goLogin(); return; }
      }
      try { await reload(); } catch { goLogin(); } finally { setLoading(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // proactive access-token refresh
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => { void refreshSession(); }, 10 * 60_000);
    return () => clearInterval(t);
  }, [me]);

  // realtime: native WebSocket at <PUBLIC_API_URL>/ws (auth message first, then {type, data} events)
  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const fire = (type: string, data: unknown) => window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: { type, data } }));
    const handle = (type: string, data: unknown) => {
      switch (type) {
        case 'ready': attempts = 0; setLive(true); break;
        case 'incident.updated': fire(type, data); break;
        case 'incident.escalated': {
          const d = data as { ref: string; level: number; target: string };
          fire(type, d);
          toast({ title: `Escalated: ${d.ref}`, body: `Level ${d.level} → ${d.target}`, urgent: true });
          break;
        }
        case 'notification': {
          const d = data as { title: string; body?: string; priority?: string };
          fire(type, d);
          toast({ title: d.title, body: d.body, urgent: d.priority === 'P1' });
          break;
        }
        case 'platform.mode': case 'platform.zone_session': void reload(); fire(type, {}); break;
        case 'session.revoked': cancelled = true; goLogin((data as { reason?: string } | null)?.reason || 'Signed in on another device'); break;
        default: break; // ping and unknown types
      }
    };
    const connect = async (url: string) => {
      if (cancelled) return;
      ws = new WebSocket(url);
      sock.current = ws;
      ws.onopen = () => ws?.send(JSON.stringify({ type: 'auth', token: getAccessToken(), deviceId: deviceId() }));
      ws.onmessage = async (ev) => {
        let msg: { type?: string; data?: unknown };
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (msg.type === 'auth_error') { setLive(false); if (!(await refreshSession())) cancelled = true; return; }
        if (msg.type) handle(msg.type, msg.data);
      };
      ws.onclose = () => {
        setLive(false);
        if (cancelled) return;
        attempts += 1;
        const delay = Math.min(10000, 1000 * 2 ** Math.min(attempts, 4)) + Math.random() * 500;
        retry = setTimeout(() => { void connect(url); }, delay);
      };
    };
    (async () => {
      const cfg = await runtimeConfig();
      if (!cancelled) setLiveConfigured(!!cfg.wsUrl);
      if (cancelled || !cfg.wsUrl) { setLive(false); return; }
      void connect(cfg.wsUrl.replace(/\/$/, '').replace(/^http/, 'ws') + '/ws');
    })();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      ws?.close(); sock.current = null; setLive(false);
    };
  }, [me?.id, me?.sessionId, reload, goLogin, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // fallback polling when websocket is not configured/connected
  useEffect(() => {
    if (!me || live) return;
    const t = setInterval(() => window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: { type: 'poll' } })), 15000);
    return () => clearInterval(t);
  }, [me, live]);

  useEffect(() => { setNotice(null); }, [pathname]);

  const signOut = useCallback(async (reason?: string) => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    goLogin(reason);
  }, [goLogin]);

  return (
    <AuthCtx.Provider value={{ me, platform, loading, live, liveConfigured, reload, signOut, toasts, dismiss: (id) => setToasts((x) => x.filter((y) => y.id !== id)), notice }}>
      {children}
    </AuthCtx.Provider>
  );
}

/** Re-run `fn` whenever a live event (or fallback poll) arrives. */
export function useLive(fn: () => void, types?: string[]) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = (e: Event) => {
      const t = (e as CustomEvent).detail?.type as string;
      if (!types || types.includes(t) || t === 'poll') ref.current();
    };
    window.addEventListener(LIVE_EVENT, h);
    return () => window.removeEventListener(LIVE_EVENT, h);
  }, [types?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
}
