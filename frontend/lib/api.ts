'use client';

export type Role = 'SUPER_ADMIN' | 'ZONE_ADMIN' | 'COMMAND_ADMIN' | 'AREA_ADMIN' | 'DPO' | 'UNIT_HEAD' | 'DISPATCHER' | 'OFFICER' | 'AUDITOR';

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut: ((reason?: string) => void) | null = null;

export function setAccessToken(t: string | null) { accessToken = t; }
export function getAccessToken() { return accessToken; }
export function setSignedOutHandler(fn: (reason?: string) => void) { onSignedOut = fn; }

/** Stable per-browser device id (the one-device rule binds sessions to it). */
export function deviceId(): string {
  if (typeof window === 'undefined') return 'server';
  let id = localStorage.getItem('npf_device_id');
  if (!id) { id = 'web-' + crypto.randomUUID(); localStorage.setItem('npf_device_id', id); }
  return id;
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${b}${os ? ' on ' + os : ''}`;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message); }
}

function headers(json = true): Record<string, string> {
  const h: Record<string, string> = { 'X-Device-Id': deviceId(), 'X-Client': 'web' };
  if (json) h['Content-Type'] = 'application/json';
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return h;
}

export async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const r = await fetch('/api/auth/refresh', { method: 'POST', headers: headers(), body: JSON.stringify({}), credentials: 'same-origin' });
        if (!r.ok) { accessToken = null; return false; }
        const d = await r.json();
        accessToken = d.accessToken;
        return true;
      } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
    })();
  }
  return refreshing;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const r = await fetch('/api' + path, {
    method: opts.method || 'GET', headers: headers(), credentials: 'same-origin',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401 && retry && !/^\/auth\/(login|totp|refresh)/.test(path)) {
    if (await refreshSession()) return api<T>(path, opts, false);
    onSignedOut?.('Session ended. Sign in again.');
    throw new ApiError(401, 'Session ended');
  }
  let data: any = null;
  try { data = await r.json(); } catch { /* empty body */ }
  if (!r.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('; ') : data?.message || `Request failed (${r.status})`;
    throw new ApiError(r.status, msg, data);
  }
  return data as T;
}

export interface RuntimeConfig { wsUrl: string; styleUrl: string; tileUrl: string; mapCenter: [number, number]; mapZoom: number; mapProvider: 'maplibre' | 'google'; googleMapsApiKey?: string }
let cfg: Promise<RuntimeConfig> | null = null;
export function runtimeConfig(): Promise<RuntimeConfig> {
  if (!cfg) cfg = fetch('/api/runtime-config').then((r) => r.json());
  return cfg;
}

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin', ZONE_ADMIN: 'Zone Admin', COMMAND_ADMIN: 'Command Admin', AREA_ADMIN: 'Area Commander',
  DPO: 'DPO', UNIT_HEAD: 'Unit Head', DISPATCHER: 'Dispatcher', OFFICER: 'Officer', AUDITOR: 'Auditor',
};

export const fmtTime = (s?: string | null) => (s ? new Date(s).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtAgo = (s?: string | null) => {
  if (!s) return '—';
  const sec = Math.round((Date.now() - new Date(s).getTime()) / 1000);
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86400)}d ago`;
};
