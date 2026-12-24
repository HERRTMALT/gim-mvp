import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useOfflineMode } from '../lib/use-offline';
import { Alert, Button, Card, Field, Input } from '../components/ui';
import { BrandMark } from '../components/Brand';

type Values = { currentPassword: string; newPassword: string; confirmPassword: string };

export function ChangePasswordPage() {
  const { user, logout } = useAuth();
  const offline = useOfflineMode();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<Values>({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      api('/auth/password', {
        method: 'POST',
        body: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      }),
    onSuccess: async () => {
      toast.success('Contraseña actualizada. Ingresá de nuevo.');
      await logout();
      navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="gym-brand-bg relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="gym-brand-grid pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3">
          <BrandMark size="lg" tone="dark" />
          <div>
            <p className="text-xl font-extrabold uppercase tracking-[0.16em] text-white">Herrt <span className="text-emerald-400">Fit</span></p>
            <p className="text-xs font-medium tracking-wide text-slate-400">Seguridad de la cuenta</p>
          </div>
        </div>
        <Card className="p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">Acceso</p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">Cambiar contraseña</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            {user?.email}. Por seguridad, al guardar se cierran todas tus sesiones.
          </p>

        {user?.mustChangePassword && (
          <Alert variant="warning" className="mt-4" title="Cambio obligatorio">
            El gimnasio pidió que cambies tu contraseña antes de seguir usando el panel.
          </Alert>
        )}

        {offline && (
          <Alert variant="warning" className="mt-4" title="Sin conexión">
            Necesitás internet para cambiar tu contraseña.
          </Alert>
        )}

        <form
          className="mt-6 space-y-4"
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
        >
          <Field
            label="Contraseña actual"
            htmlFor="currentPassword"
            error={errors.currentPassword?.message}
            required
          >
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              autoFocus
              {...register('currentPassword', { required: 'Ingresá tu contraseña actual' })}
            />
          </Field>
          <Field
            label="Contraseña nueva"
            htmlFor="newPassword"
            error={errors.newPassword?.message}
            required
          >
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              {...register('newPassword', {
                required: 'Elegí una contraseña nueva',
                minLength: { value: 8, message: 'Mínimo 8 caracteres' },
              })}
            />
          </Field>
          <Field
            label="Repetir contraseña nueva"
            htmlFor="confirmPassword"
            error={errors.confirmPassword?.message}
            required
          >
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              {...register('confirmPassword', {
                required: 'Repetí la contraseña nueva',
                validate: (value) => value === watch('newPassword') || 'Las contraseñas no coinciden',
              })}
            />
          </Field>

          <Button type="submit" className="w-full" disabled={offline || mutation.isPending}>
            {mutation.isPending ? 'Guardando…' : 'Guardar contraseña'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void logout()}
          >
            Cerrar sesión
          </Button>
        </form>
        </Card>
      </div>
    </div>
  );
}
