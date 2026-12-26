import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';
import { homePathForRole, useAuth } from '../lib/auth';
import type { AuthUser } from '../../shared/types';
import { Alert, Button, Card, Spinner } from '../components/ui';
import { BrandMark } from '../components/Brand';
import { LegalLinks } from '../components/LegalLinks';

type VerifyState = 'verifying' | 'success' | 'error' | 'missing';

export function VerifyLoginPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { retryAuth } = useAuth();
  const [state, setState] = useState<VerifyState>(token ? 'verifying' : 'missing');
  const [message, setMessage] = useState('');
  const started = useRef(false);

  // Abrir el link confirma el correo. Si se abre en el mismo navegador/PWA que
  // pidió el login, reclamamos la sesión acá; si es otro, la reclama el original.
  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void confirm();
  }, [token]);

  async function confirm() {
    setState('verifying');
    setMessage('');
    try {
      await api('/auth/login/verify', { method: 'POST', body: { token } });
      try {
        const pending = await api<{ verified: boolean; user?: AuthUser }>('/auth/login/pending', {
          timeoutMs: 5000,
        });
        if (pending.verified && pending.user) {
          await retryAuth();
          navigate(homePathForRole(pending.user.role, pending.user.gymId), { replace: true });
          return;
        }
      } catch {
        // Si no se pudo consultar el pending, mostramos el éxito igual.
      }
      setState('success');
    } catch (error) {
      setMessage(getErrorMessage(error));
      setState('error');
    }
  }

  return (
    <div className="gym-brand-bg relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="gym-brand-grid pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3">
          <BrandMark size="lg" tone="dark" />
          <div>
            <p className="text-xl font-extrabold uppercase tracking-[0.16em] text-white">
              Herrt <span className="text-emerald-400">Fit</span>
            </p>
            <p className="text-xs font-medium tracking-wide text-slate-400">Acceso seguro</p>
          </div>
        </div>

        <Card className="p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Confirmar ingreso</h1>
          <p className="mt-1 text-sm text-slate-500">
            El ingreso se completa en el navegador desde donde pediste la verificación.
          </p>

          {state === 'verifying' && (
            <div className="mt-6 flex items-center gap-3 text-sm text-slate-600">
              <Spinner className="h-5 w-5" />
              Confirmando el correo…
            </div>
          )}

          {state === 'missing' && (
            <div className="mt-6 space-y-4">
              <Alert variant="danger" title="Enlace incompleto">
                El enlace no tiene un token válido. Pedí un nuevo ingreso.
              </Alert>
              <Link to="/login" className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                Volver a iniciar sesión
              </Link>
            </div>
          )}

          {state === 'success' && (
            <div className="mt-6 space-y-4">
              <Alert variant="success" title="Correo confirmado">
                Ya podés volver al navegador donde iniciaste sesión: se conecta solo y queda verificado para futuros ingresos.
              </Alert>
              <Link to="/login" className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                Ir al ingreso
              </Link>
            </div>
          )}

          {state === 'error' && (
            <div className="mt-6 space-y-4">
              <Alert variant="danger" title="No pudimos confirmar el ingreso">
                {message}
              </Alert>
              <p className="text-sm text-slate-500">
                Si ya confirmaste antes, probá entrar al panel. Si no, pedí un nuevo ingreso y usá el enlace del último correo.
              </p>
              <div className="flex flex-col gap-2">
                <Button type="button" onClick={() => void confirm()}>Reintentar confirmación</Button>
                <Link to="/login" className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  Volver a iniciar sesión
                </Link>
              </div>
            </div>
          )}
        </Card>
        <div className="mt-6 flex justify-center text-xs text-slate-300">
          <LegalLinks audience="public" />
        </div>
      </div>
    </div>
  );
}
