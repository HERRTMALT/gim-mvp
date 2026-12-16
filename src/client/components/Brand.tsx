import { cn } from '../lib/utils';
import iconUrl from '../assets/brand/icon.svg';
import logoUrl from '../assets/brand/logo.svg';

type BrandProps = {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  /** 'mark' = icon only, 'full' = icon + wordmark image, 'lockup' = icon + text */
  variant?: 'mark' | 'full' | 'lockup';
  tone?: 'dark' | 'light';
  subtitle?: string;
};

const sizes = {
  sm: { mark: 'h-8 w-8', logo: 'h-7', text: 'text-base', sub: 'text-[11px]' },
  md: { mark: 'h-10 w-10', logo: 'h-9', text: 'text-lg', sub: 'text-xs' },
  lg: { mark: 'h-12 w-12', logo: 'h-11', text: 'text-2xl', sub: 'text-sm' },
};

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
          ? 'bg-white/10 text-emerald-400 ring-white/10'
          : 'bg-slate-950 text-emerald-400 ring-slate-800',
        s.mark,
        className,
      )}
      aria-hidden="true"
    >
      <img
        src={iconUrl}
        alt=""
        className={cn('h-full w-full object-contain', tone === 'dark' ? 'invert' : 'invert')}
        draggable={false}
      />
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
      <div className={cn('flex min-w-0 items-center gap-3', className)}>
        <img
          src={logoUrl}
          alt="Herrt Fit"
          className={cn(
            s.logo,
            'w-auto max-w-full object-contain',
            light ? '' : 'brightness-0 invert',
          )}
          draggable={false}
        />
        {subtitle && (
          <span className={cn('sr-only')}>{subtitle}</span>
        )}
      </div>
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
