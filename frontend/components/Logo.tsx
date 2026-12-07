/* eslint-disable @next/next/no-img-element */
/**
 * NPF crest. To change it, replace /public/brand/npf-logo.png (transparent PNG, square) — nothing else.
 * Favicon/app icons are app/icon.png and app/apple-icon.png (regenerate from the same file).
 */
export const LOGO_SRC = '/brand/npf-logo.png';

export function Logo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return <img src={LOGO_SRC} width={size} height={size} alt="Nigeria Police Force crest" className={`shrink-0 select-none object-contain ${className}`} draggable={false} />;
}

/** Crest on a soft white disc, for dark (navy) backgrounds. */
export function LogoBadge({ size = 44, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-white/20 ${className}`} style={{ width: size, height: size }}>
      <Logo size={Math.round(size * 0.82)} />
    </span>
  );
}

export function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <div className="min-w-0 leading-tight">
      <div className={`text-[10.5px] font-semibold uppercase tracking-[.16em] ${dark ? 'text-yellow' : 'text-royal'}`}>Nigeria Police Force</div>
      <div className={`truncate text-[14px] font-semibold ${dark ? 'text-white' : 'text-navy'}`}>Emergency Response</div>
    </div>
  );
}
