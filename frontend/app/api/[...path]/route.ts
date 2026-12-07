import { NextRequest } from 'next/server';

/**
 * Same-origin proxy to the Spring Boot API, so the refresh token can live in an httpOnly cookie on the
 * dashboard's own domain. BACKEND_INTERNAL_URL is read at runtime (e.g. http://backend:4000 in compose).
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PASS_REQ = ['authorization', 'content-type', 'x-device-id', 'x-client', 'cookie', 'user-agent'];
const PASS_RES = ['content-type', 'set-cookie', 'retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining'];

async function proxy(req: NextRequest, { params }: { params: { path: string[] } }) {
  const base = process.env.BACKEND_INTERNAL_URL || 'http://backend:4000';
  const url = new URL(`${base.replace(/\/$/, '')}/${params.path.map(encodeURIComponent).join('/')}`);
  url.search = req.nextUrl.search;
  const headers = new Headers();
  for (const h of PASS_REQ) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  // Forward X-Forwarded-For unchanged (as set by Cloudflare + Traefik) so the API resolves the client IP
  // with the same TRUST_PROXY_HOPS as direct API traffic. The API never trusts more than that many hops.
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) headers.set('x-forwarded-for', fwd);
  const init: RequestInit = { method: req.method, headers, redirect: 'manual', cache: 'no-store' };
  if (!['GET', 'HEAD'].includes(req.method)) init.body = await req.arrayBuffer();
  let res: Response;
  try { res = await fetch(url, init); }
  catch { return Response.json({ message: 'API unreachable' }, { status: 502 }); }
  const out = new Headers();
  for (const h of PASS_RES) {
    if (h === 'set-cookie') {
      const cookies = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
      for (const c of cookies) out.append('set-cookie', c);
    } else { const v = res.headers.get(h); if (v) out.set(h, v); }
  }
  out.set('cache-control', 'no-store');
  return new Response(res.body, { status: res.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
