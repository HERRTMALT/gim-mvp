import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Card, Field, Input } from '../components/ui';

type Values = { currentPassword: string; newPassword: string; confirmPassword: string };

export function ChangePasswordPage() {
  const { user, logout } = useAuth();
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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cambiar contraseña</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user?.email}. Por seguridad, al guardar se cierran todas tus sesiones.
        </p>

        {user?.mustChangePassword && (
          <Alert variant="warning" className="mt-4" title="Cambio obligatorio">
            El gimnasio pidió que cambies tu contraseña antes de seguir usando el panel.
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

          <Button type="submit" className="w-full" disabled={mutation.isPending}>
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
  );
}
