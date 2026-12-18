import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';
import { homePathForRole, useAuth } from '../lib/auth';
import { Alert, Button, Card, Spinner } from '../components/ui';
import { BrandMark } from '../components/Brand';

type VerifyState = 'idle' | 'verifying' | 'success' | 'error';

export function VerifyLoginPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { status, user } = useAuth();
  const [state, setState] = useState<VerifyState>('idle');
  const [message, setMessage] = useState('');

  // Si ya hay sesión activa, redirigir.
  useEffect(() => {
    if (status === 'authenticated' && user) {
      navigate(homePathForRole(user.role), { replace: true });
    }
  }, [status, user, navigate]);

  async function handleVerify() {
    if (!token || state === 'verifying' || state === 'success') return;
    setState('verifying');
    setMessage('');
    try {
      await api('/auth/login/verify', { method: 'POST', body: { token } });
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
            Confirmá el enlace del correo. El ingreso se completa en el navegador desde donde pediste la verificación.
          </p>

          {!token && (
            <div className="mt-6 space-y-4">
              <Alert variant="danger" title="Enlace incompleto">
                El enlace no tiene un token válido. Pedí un nuevo ingreso.
              </Alert>
              <Link to="/login" className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                Volver a iniciar sesión
              </Link>
            </div>
          )}

          {token && state !== 'success' && state !== 'error' && (
            <div className="mt-6 space-y-4">
              <p className="text-sm text-slate-600">
                Por seguridad, el enlace se puede usar una sola vez y vence en 15 minutos.
              </p>
              <Button type="button" className="w-full" onClick={() => void handleVerify()} disabled={state === 'verifying'}>
                {state === 'verifying' ? <Spinner className="h-4 w-4" /> : null}
                {state === 'verifying' ? 'Confirmando…' : 'Confirmar ingreso'}
              </Button>
            </div>
          )}

          {state === 'success' && (
            <div className="mt-6">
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
                Si ya confirmaste antes, probá entrar al panel. Si no, pedí un nuevo ingreso y usá el enlace del último correo (los anteriores dejan de valer).
              </p>
              <div className="flex flex-col gap-2">
                <Link to="/login" className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                  Volver a iniciar sesión
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
