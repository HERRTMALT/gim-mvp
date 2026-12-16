import type { CSSProperties } from 'react';
import { cn } from '../lib/utils';
import iconUrl from '../assets/brand/icon.svg';
import iconPngUrl from '../assets/brand/icon.png';
import logoUrl from '../assets/brand/logo.svg';

type BrandProps = {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  /** 'mark' = icon only, 'full' = full logo svg, 'lockup' = icon + text */
  variant?: 'mark' | 'full' | 'lockup';
  tone?: 'dark' | 'light';
  subtitle?: string;
};

const sizes = {
  sm: { mark: 'h-8 w-8', logo: 'h-9', text: 'text-base', sub: 'text-[11px]' },
  md: { mark: 'h-10 w-10', logo: 'h-11', text: 'text-lg', sub: 'text-xs' },
  lg: { mark: 'h-12 w-12', logo: 'h-14', text: 'text-2xl', sub: 'text-sm' },
};

/**
 * El glifo se pinta con `currentColor` mediante mask-image, para que siga el
 * acento activo y el modo claro/oscuro. El SVG original queda como fallback.
 */
export function BrandGlyph({
  className,
}: {
  className?: string;
}) {
  return (
    <span
      className={cn('inline-block shrink-0 bg-current', className)}
      style={{ maskImage: `url("${iconUrl}")`, WebkitMaskImage: `url("${iconUrl}")`, maskRepeat: 'no-repeat', maskPosition: 'center', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', WebkitMaskPosition: 'center', WebkitMaskSize: 'contain' } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** Logo completo en SVG: se colorea con `currentColor` según el tema. */
export function BrandLogo({
  className,
}: {
  className?: string;
}) {
  return (
    <span
      className={cn('inline-block shrink-0 bg-current', className)}
      style={{ maskImage: `url("${logoUrl}")`, WebkitMaskImage: `url("${logoUrl}")`, maskRepeat: 'no-repeat', maskPosition: 'left center', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', WebkitMaskPosition: 'left center', WebkitMaskSize: 'contain' } as CSSProperties}
      role="img"
      aria-label="Herrt Fit"
    />
  );
}

export function BrandMark({
  className,
  size = 'md',
  tone = 'light',
}: Pick<BrandProps, 'className' | 'size' | 'tone'>) {
  const s = sizes[size];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-xl p-1.5 shadow-sm ring-1 ring-inset',
        tone === 'dark'
          ? 'bg-white/10 ring-white/10 text-emerald-400'
          : 'bg-slate-950 ring-slate-800 text-emerald-400',
        s.mark,
        className,
      )}
      aria-hidden="true"
    >
      <BrandGlyph className="h-full w-full" />
    </span>
  );
}

export function Brand({
  className,
  size = 'md',
  variant = 'lockup',
  tone = 'dark',
  subtitle,
}: BrandProps) {
  const s = sizes[size];
  const light = tone === 'light';

  if (variant === 'mark') {
    return <BrandMark className={className} size={size} tone={tone} />;
  }

  if (variant === 'full') {
    return (
      <span className={cn('inline-flex min-w-0 items-center', className)}>
        <BrandLogo className={cn(s.logo, 'w-36 max-w-full sm:w-48')} />
        {subtitle ? <span className="sr-only">{subtitle}</span> : null}
      </span>
    );
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <BrandMark size={size} tone={tone} />
      <div className="min-w-0">
        <p
          className={cn(
            'truncate font-extrabold uppercase tracking-[0.14em] leading-tight',
            s.text,
            light ? 'text-slate-900' : 'text-white',
          )}
        >
          Herrt <span className="text-emerald-400">Fit</span>
        </p>
        {subtitle && (
          <p className={cn('truncate font-medium leading-tight mt-0.5', s.sub, light ? 'text-slate-500' : 'text-slate-400')}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export { iconPngUrl, iconUrl, logoUrl };
