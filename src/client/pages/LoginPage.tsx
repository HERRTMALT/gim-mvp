import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { homePathForRole, useAuth } from '../lib/auth';
import { api, ApiError, getErrorMessage } from '../lib/api';
import type { AuthUser } from '../../shared/types';
import { Alert, Button, Field, Input, Spinner } from '../components/ui';
import { BrandMark } from '../components/Brand';
import { InstallAppButton } from '../components/InstallAppButton';
import { LegalLinks } from '../components/LegalLinks';

type LoginValues = { email: string; password: string };

export function LoginPage() {
  const { status, user, login, gymName, authError, retryAuth } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [cooldownEndsAt, setCooldownEndsAt] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationExpired, setVerificationExpired] = useState(false);
  const verificationDeadline = useRef(0);

  useEffect(() => {
    if (cooldownEndsAt === null) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((cooldownEndsAt - Date.now()) / 1000));
      setCooldownSeconds(remaining);
      if (remaining === 0) setCooldownEndsAt(null);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownEndsAt]);

  // Si la app se recargó mientras confirmábamos desde el correo (típico en la
  // PWA instalada al volver de la app de mail), recuperamos el pending guardado.
  const pendingChecked = useRef(false);
  useEffect(() => {
    if (status !== 'unauthenticated' || pendingChecked.current) return;
    pendingChecked.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const result = await api<{ verified: boolean; pending?: boolean; user?: AuthUser }>(
          '/auth/login/pending',
          { timeoutMs: 5000 },
        );
        if (cancelled) return;
        if (result.verified && result.user) {
          await retryAuth();
          toast.success('Bienvenido');
          navigate(homePathForRole(result.user.role, result.user.gymId), { replace: true });
          return;
        }
        if (result.pending) {
          verificationDeadline.current = Date.now() + 15 * 60 * 1000;
          setVerificationExpired(false);
          setVerificationSent(true);
        }
      } catch {
        // Sin conexión: el formulario de ingreso sigue disponible.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, navigate, retryAuth]);

  // La confirmación del correo puede hacerse en otro navegador o app de email.
  // Esta ventana espera y reclama la sesión acá, donde se pidió el ingreso.
  useEffect(() => {
    if (!verificationSent || verificationExpired) return;
    const controller = new AbortController();
    let cancelled = false;
    let timer = 0;

    const poll = async () => {
      if (cancelled) return;
      if (Date.now() > verificationDeadline.current) {
        setVerificationExpired(true);
        toast.error('El enlace venció. Ingresá de nuevo para recibir otro correo.');
        return;
      }
      try {
        const result = await api<{ verified: boolean; pending?: boolean; user?: AuthUser }>(
          '/auth/login/pending',
          {
            signal: controller.signal,
            timeoutMs: 5000,
          },
        );
        if (cancelled) return;
        if (result.verified && result.user) {
          await retryAuth();
          toast.success('Bienvenido');
          navigate(homePathForRole(result.user.role, result.user.gymId), { replace: true });
          return;
        }
        if (result.pending === false) {
          // Otra pestaña del mismo navegador pudo reclamar la sesión, o el
          // pending venció. Revalidamos antes de avisar que venció.
          await retryAuth();
          if (cancelled) return;
          setVerificationExpired(true);
          toast.error('El enlace venció. Ingresá de nuevo para recibir otro correo.');
          return;
        }
      } catch {
        // Sin conexión o timeout: volvemos a intentar.
      }
      if (!cancelled) timer = window.setTimeout(poll, 2000);
    };

    timer = window.setTimeout(poll, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [verificationSent, verificationExpired, navigate, retryAuth]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ defaultValues: { email: '', password: '' } });

  const mutation = useMutation({
    mutationFn: async (values: LoginValues) => {
      return login(values.email, values.password);
    },
    onSuccess: (authenticatedUser) => {
      if (!authenticatedUser) {
        verificationDeadline.current = Date.now() + 15 * 60 * 1000;
        setVerificationExpired(false);
        setVerificationSent(true);
        return;
      }
      toast.success('Bienvenido');
      navigate(homePathForRole(authenticatedUser.role, authenticatedUser.gymId), { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 429) {
        const seconds = (error.details as { retryAfterSeconds?: number } | undefined)
          ?.retryAfterSeconds;
        if (seconds && seconds > 0) {
          // El servidor ya envía la espera exacta: no hace falta consultar de nuevo.
          setCooldownEndsAt(Date.now() + seconds * 1000);
          setCooldownSeconds(seconds);
          return;
        }
      }
      toast.error(getErrorMessage(error));
    },
  });

  if (status === 'authenticated' && user) {
    return <Navigate to={homePathForRole(user.role, user.gymId)} replace />;
  }

  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <div className="gym-brand-bg relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div className="gym-brand-grid pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -right-24 top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 bottom-24 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative flex items-center gap-4">
          <BrandMark size="lg" tone="dark" className="h-14 w-14 rounded-2xl" />
          <div>
            <p className="text-2xl font-extrabold uppercase tracking-[0.18em] text-white">
              Herrt <span className="text-emerald-400">Fit</span>
            </p>
            <p className="mt-1 text-xs font-medium uppercase tracking-[0.24em] text-slate-400">
              Sistema de gestión
            </p>
          </div>
        </div>

        <div className="relative max-w-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-emerald-400">
            Gestión profesional
          </p>
          <h2 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-white xl:text-5xl">
            Tu gimnasio,
            <span className="block text-slate-300">con orden y control.</span>
          </h2>
          <p className="mt-6 max-w-md text-base leading-relaxed text-slate-400">
            Socios, cuotas, rutinas y eventos en un solo lugar. Una herramienta clara para
            trabajar todos los días con confianza.
          </p>

          <div className="mt-10 grid max-w-md gap-4">
            {[
              'Panel administrativo claro y rápido',
              'Portal de socios con acceso seguro',
              'Rutinas, pagos y seguimiento centralizados',
            ].map((item) => (
              <div key={item} className="flex items-center gap-3 text-sm text-slate-300">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </span>
                {item}
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center justify-between gap-6 border-t border-white/10 pt-8 text-xs text-slate-500">
          <p className="uppercase tracking-[0.2em]">{gymName}</p>
          <p>Acceso seguro al panel</p>
        </div>
      </div>

      <div className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark size="md" tone="light" />
            <div>
              <p className="text-lg font-extrabold uppercase tracking-[0.16em] text-slate-900">
                Herrt <span className="text-emerald-600">Fit</span>
              </p>
              <p className="text-xs font-medium tracking-wide text-slate-500">{gymName}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_rgba(15,23,42,0.06)] sm:p-8">
            <div className="mb-7">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">
                Acceso
              </p>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.7rem]">
                Ingresá al panel
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Entrá con tu email y contraseña. Si sos socio y todavía no tenés cuenta, podés
                crearla.
              </p>
            </div>

            {status === 'error' && (
              <Alert variant="warning" title="No pudimos verificar tu acceso" className="mb-5">
                <div className="space-y-2">
                  <p>{authError ?? 'Revisá tu conexión e intentá de nuevo.'}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void retryAuth()}>
                    Reintentar conexión
                  </Button>
                </div>
              </Alert>
            )}

            {verificationSent && !verificationExpired && (
              <Alert variant="warning" title="Confirmá el acceso desde tu email" className="mb-5">
                Enviamos un enlace. Podés abrirlo desde el correo (incluso en otro navegador): esta ventana se conecta sola y completa el ingreso aquí. El enlace vence en 15 minutos.
              </Alert>
            )}

            {verificationExpired && (
              <Alert variant="danger" title="El enlace venció" className="mb-5">
                Volvé a ingresar para recibir un correo nuevo.
              </Alert>
            )}

            {cooldownSeconds > 0 && (
              <Alert variant="warning" title="Demasiados intentos fallidos" className="mb-5">
                Esperá {cooldownSeconds} {cooldownSeconds === 1 ? 'segundo' : 'segundos'} antes de
                volver a intentar.
              </Alert>
            )}

            <form
              className="space-y-4"
              onSubmit={handleSubmit((values) => mutation.mutate(values))}
              noValidate
            >
              <Field label="Email" htmlFor="email" error={errors.email?.message} required>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    className="pl-10"
                    placeholder="tu@email.com"
                    {...register('email', { required: 'Ingresá tu email' })}
                  />
                </div>
              </Field>

              <Field label="Contraseña" htmlFor="password" error={errors.password?.message} required>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="pl-10 pr-11"
                    placeholder="Tu contraseña"
                    {...register('password', { required: 'Ingresá la contraseña' })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <div className="flex items-center justify-end">
                <Link
                  to="/recuperar-contrasena"
                  className="text-sm font-medium text-slate-600 underline-offset-4 transition hover:text-slate-900 hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={mutation.isPending || cooldownSeconds > 0 || (verificationSent && !verificationExpired)}
              >
                {mutation.isPending ? (
                  <Spinner />
                ) : cooldownSeconds > 0 ? (
                  <Timer className="h-4 w-4" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                {mutation.isPending
                  ? 'Ingresando…'
                  : verificationSent && !verificationExpired
                    ? 'Esperando confirmación…'
                    : cooldownSeconds > 0
                      ? `Esperá ${cooldownSeconds}s`
                      : 'Ingresar'}
              </Button>
            </form>

            <div className="mt-6 border-t border-slate-200 pt-5">
              <p className="text-center text-sm text-slate-500">
                ¿Todavía no tenés cuenta?{' '}
                <Link to="/register" className="font-semibold text-slate-900 underline-offset-4 hover:underline">
                  Crear cuenta de socio
                </Link>
              </p>
            </div>

            <div className="mt-5 flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <p>
                Por seguridad, el acceso puede quedar temporalmente en espera después de varios
                intentos fallidos.
              </p>
            </div>

            <InstallAppButton className="mt-4 w-full" />
          </div>

          <p className="mt-6 text-center text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
            {gymName} · Sistema de gestión interno
          </p>
          <div className="mt-3 flex justify-center text-xs text-slate-500">
            <LegalLinks audience="public" />
          </div>
        </div>
      </div>
    </div>
  );
}
