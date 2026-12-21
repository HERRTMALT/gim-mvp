import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { Alert, Button, Card, Field, Input } from '../components/ui';
import { BrandMark } from '../components/Brand';
import { LegalLinks } from '../components/LegalLinks';

type Values = { password: string; confirmPassword: string };

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<Values>({ defaultValues: { password: '', confirmPassword: '' } });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      api('/auth/password-reset/confirm', {
        method: 'POST',
        body: { token, password: values.password },
      }),
    onSuccess: () => {
      toast.success('Contraseña actualizada. Ya podés ingresar.');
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
            <p className="text-xs font-medium tracking-wide text-slate-400">Nueva contraseña</p>
          </div>
        </div>
        <Card className="p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Nueva contraseña</h1>
        <p className="mt-1 text-sm text-slate-500">Elegí una contraseña de al menos 8 caracteres.</p>

        {!token ? (
          <div className="mt-6 space-y-4">
            <Alert variant="danger" title="Enlace inválido">
              El enlace no tiene un token válido. Pedí uno nuevo.
            </Alert>
            <Link
              to="/recuperar-contrasena"
              className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Pedir otro enlace
            </Link>
          </div>
        ) : (
          <form
            className="mt-6 space-y-4"
            onSubmit={handleSubmit((values) => mutation.mutate(values))}
            noValidate
          >
            <Field label="Contraseña" htmlFor="password" error={errors.password?.message} required>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                autoFocus
                {...register('password', {
                  required: 'Elegí una contraseña',
                  minLength: { value: 8, message: 'Mínimo 8 caracteres' },
                })}
              />
            </Field>
            <Field
              label="Repetir contraseña"
              htmlFor="confirmPassword"
              error={errors.confirmPassword?.message}
              required
            >
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                {...register('confirmPassword', {
                  required: 'Repetí la contraseña',
                  validate: (value) => value === watch('password') || 'Las contraseñas no coinciden',
                })}
              />
            </Field>

            <Button type="submit" className="w-full" disabled={mutation.isPending}>
              {mutation.isPending ? 'Guardando…' : 'Guardar contraseña'}
            </Button>
          </form>
        )}
        </Card>
        <div className="mt-6 flex justify-center text-xs text-slate-300">
          <LegalLinks audience="public" />
        </div>
      </div>
    </div>
  );
}
