import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

type LegalLinksProps = {
  audience?: 'gimnasios' | 'socios' | 'public';
  className?: string;
};

const LINK_CLASS = 'underline-offset-4 transition hover:underline';

export function LegalLinks({ audience = 'public', className }: LegalLinksProps) {
  if (audience === 'public') {
    return (
      <nav aria-label="Información legal" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
        <Link to="/legal" className={LINK_CLASS}>
          Términos y privacidad
        </Link>
      </nav>
    );
  }

  const base = `/legal/${audience}`;
  const prefix = audience === 'gimnasios' ? 'del gimnasio' : 'del socio';

  return (
    <nav aria-label="Información legal" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <Link to={`${base}/terminos`} className={LINK_CLASS}>
        Términos de uso
      </Link>
      <span aria-hidden="true">·</span>
      <Link to={`${base}/privacidad`} className={LINK_CLASS}>
        Privacidad {prefix}
      </Link>
      <span aria-hidden="true">·</span>
      <Link to="/legal" className={LINK_CLASS}>
        Centro legal
      </Link>
    </nav>
  );
}
