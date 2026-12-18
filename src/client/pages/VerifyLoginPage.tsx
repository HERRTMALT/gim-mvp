import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';
import { homePathForRole, useAuth } from '../lib/auth';
import { Alert, Button, Card, Spinner } from '../components/ui';
import { BrandMark } from '../components/Brand';

type VerifyState =
  | { kind: 'waiting' }
  | { kind: 'verifying' }
  | { kind: 'success' }
  | { kind: 'error'; message: string };

export function VerifyLoginPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { status, user, retryAuth } = useAuth();
  const started = useRef(false);
  const [state, setState] = useState<VerifyState>(
    token ? { kind: 'waiting' } : { kind: 'error', message: 'El enlace no tiene un token válido.' },
  );

  useEffect(() => {
    if (!token || status === 'loading' || started.current) return;
    started.current = true;
    setState({ kind: 'verifying' });
    void (async () => {
      try {
        await api('/auth/login/verify', { method: 'POST', body: { token } });
        await retryAuth();
        setState({ kind: 'success' });
      } catch (error) {
        setState({ kind: 'error', message: getErrorMessage(error) });
      }
    })();
  }, [token, status, retryAuth]);

  useEffect(() => {
    if (state.kind === 'success' && status === 'authenticated' && user) {
      navigate(homePathForRole(user.role), { replace: true });
    }
  }, [state.kind, status, user, navigate]);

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
            Verificamos que este sea tu dispositivo para terminar el inicio de sesión.
          </p>

          {(state.kind === 'waiting' || state.kind === 'verifying') && (
            <div className="mt-8 flex items-center gap-3 text-sm text-slate-600">
              <Spinner className="h-5 w-5" />
              Confirmando el acceso…
            </div>
          )}

          {state.kind === 'success' && (
            <div className="mt-8 space-y-4">
              <Alert variant="success" title="Acceso confirmado">
                Este dispositivo quedó verificado por 30 días. Te estamos redirigiendo.
              </Alert>
            </div>
          )}

          {state.kind === 'error' && (
            <div className="mt-6 space-y-4">
              <Alert variant="danger" title="No pudimos confirmar el ingreso">
                {state.message}
              </Alert>
              <Link
                to="/login"
                className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Volver a iniciar sesión
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
