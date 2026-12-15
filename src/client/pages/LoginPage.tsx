import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { homePathForRole, useAuth } from '../lib/auth';
import { ApiError, getErrorMessage } from '../lib/api';
import { Alert, Button, Field, Input, Spinner } from '../components/ui';

type LoginValues = { email: string; password: string };

export function LoginPage() {
  const { status, user, login, gymName, authError, retryAuth } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [cooldownEndsAt, setCooldownEndsAt] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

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
      toast.success('Bienvenido');
      navigate(homePathForRole(authenticatedUser.role), { replace: true });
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
    return <Navigate to={homePathForRole(user.role)} replace />;
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-10">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-teal-500/20 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3 text-white">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 shadow-lg shadow-emerald-500/30 font-black tracking-tight" aria-hidden="true">
            HF
          </div>
          <div>
            <p className="text-xl font-bold leading-tight">Herrt <span className="text-emerald-400">Fit</span></p>
            <p className="text-sm text-slate-400">Panel de gestión</p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white p-6 shadow-2xl sm:p-8">
          <div className="mb-6 space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Ingresá al panel</h1>
            <p className="text-sm text-slate-500">
              Entrá con tu email y contraseña. Si sos socio y todavía no tenés cuenta, podés crearla.
            </p>
          </div>

          {status === 'error' && (
            <Alert variant="warning" title="No pudimos verificar tu acceso" className="mb-4">
              <div className="space-y-2">
                <p>{authError ?? 'Revisá tu conexión e intentá de nuevo.'}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void retryAuth()}>
                  Reintentar conexión
                </Button>
              </div>
            </Alert>
          )}

          {cooldownSeconds > 0 && (
            <Alert variant="warning" title="Demasiados intentos fallidos" className="mb-4">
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
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  className="pl-9"
                  placeholder="tu@email.com"
                  {...register('email', { required: 'Ingresá tu email' })}
                />
              </div>
            </Field>

            <Field label="Contraseña" htmlFor="password" error={errors.password?.message} required>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoFocus
                  className="pl-9 pr-10"
                  placeholder="Tu contraseña"
                  {...register('password', { required: 'Ingresá la contraseña' })}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={mutation.isPending || cooldownSeconds > 0}
            >
              {mutation.isPending ? (
                <Spinner />
              ) : cooldownSeconds > 0 ? (
                <Timer className="h-4 w-4" />
              ) : (
                <LockKeyhole className="h-4 w-4" />
              )}
              {mutation.isPending
                ? 'Ingresando…'
                : cooldownSeconds > 0
                  ? `Esperá ${cooldownSeconds}s`
                  : 'Ingresar'}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">
            <Link
              to="/recuperar-contrasena"
              className="font-semibold text-emerald-700 hover:text-emerald-800"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </p>

          <p className="mt-2 text-center text-sm text-slate-500">
            ¿Todavía no tenés cuenta?{' '}
            <Link to="/register" className="font-semibold text-emerald-700 hover:text-emerald-800">
              Crear cuenta de socio
            </Link>
          </p>

          <div className="mt-6 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p>
              Por seguridad, el acceso puede quedar temporalmente en espera después de varios
              intentos fallidos.
            </p>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          {gymName} · Sistema de gestión interno
        </p>
      </div>
    </div>
  );
}
