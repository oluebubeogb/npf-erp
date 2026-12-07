/* eslint-disable @next/next/no-img-element */
/**
 * NPF crest. To change it, replace /public/brand/npf-logo.png (transparent PNG, square) — nothing else.
 * Favicon/app icons are app/icon.png and app/apple-icon.png (regenerate from the same file).
 */
export const LOGO_SRC = '/brand/npf-logo.png';

export function Logo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return <img src={LOGO_SRC} width={size} height={size} alt="Nigeria Police Force crest" className={`shrink-0 select-none object-contain ${className}`} draggable={false} />;
}

/**
 * Crest for dark (navy) backgrounds, e.g. the sidebar. The logo already carries its own light circular
 * badge, so no extra tile is drawn behind it.
 */
export function LogoBadge({ size = 44, className = '' }: { size?: number; className?: string }) {
  return <Logo size={size} className={`drop-shadow-[0_2px_6px_rgba(0,0,0,.25)] ${className}`} />;
}

export function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <div className="min-w-0 leading-tight">
      <div className={`text-[10.5px] font-semibold uppercase tracking-[.16em] ${dark ? 'text-yellow' : 'text-royal'}`}>Nigeria Police Force</div>
      <div className={`truncate text-[13px] font-semibold ${dark ? 'text-white' : 'text-navy'}`}>Emergency Response</div>
    </div>
  );
}
