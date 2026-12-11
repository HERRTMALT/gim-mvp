import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Dumbbell, KeyRound, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Field, Input } from '../components/ui';

type RegisterValues = {
  gymSlug: string;
  firstName: string;
  lastName: string;
  email: string;
  dni: string;
  phone: string;
  portalPassword: string;
  password: string;
};

export function RegisterPage() {
  const { gymName } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialGymSlug = (searchParams.get('gym') ?? '').trim();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    defaultValues: {
      gymSlug: initialGymSlug,
      firstName: '',
      lastName: '',
      email: '',
      dni: '',
      phone: '',
      portalPassword: '',
      password: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: RegisterValues) =>
      api('/auth/register', { method: 'POST', body: values }),
    onSuccess: () => {
      toast.success('Cuenta creada. Ya podés ingresar.');
      navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center justify-center gap-3 text-white">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 shadow-lg shadow-emerald-500/30">
            <Dumbbell className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xl font-bold leading-tight">{gymName}</p>
            <p className="text-sm text-slate-400">Alta de socios</p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white p-6 shadow-2xl sm:p-8">
          <div className="mb-6 space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Crear cuenta de socio</h1>
            <p className="text-sm text-slate-500">
              Pedile al gimnasio la contraseña de alta. Con ese dato creás tu cuenta y accedés a tus
              rutinas.
            </p>
          </div>

          <form
            className="space-y-4"
            onSubmit={handleSubmit((values) => mutation.mutate(values))}
            noValidate
          >
            <Field
              label="Código del gimnasio (slug)"
              htmlFor="gymSlug"
              error={errors.gymSlug?.message}
              hint="Te lo da el gimnasio o viene en tu enlace de alta."
              required
            >
              <Input
                id="gymSlug"
                autoComplete="off"
                placeholder="ej. mi-gimnasio"
                {...register('gymSlug', { required: 'Ingresá el código del gimnasio' })}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="firstName" error={errors.firstName?.message} required>
                <Input
                  id="firstName"
                  autoComplete="given-name"
                  {...register('firstName', { required: 'Ingresá tu nombre' })}
                />
              </Field>
              <Field label="Apellido" htmlFor="lastName" error={errors.lastName?.message} required>
                <Input
                  id="lastName"
                  autoComplete="family-name"
                  {...register('lastName', { required: 'Ingresá tu apellido' })}
                />
              </Field>
            </div>

            <Field label="Email" htmlFor="email" error={errors.email?.message} required>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                {...register('email', { required: 'Ingresá tu email' })}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="DNI" htmlFor="dni" error={errors.dni?.message}>
                <Input id="dni" inputMode="numeric" {...register('dni')} />
              </Field>
              <Field label="Teléfono" htmlFor="phone" error={errors.phone?.message}>
                <Input id="phone" autoComplete="tel" {...register('phone')} />
              </Field>
            </div>

            <Field
              label="Contraseña del gimnasio"
              htmlFor="portalPassword"
              error={errors.portalPassword?.message}
              hint="Te la entrega el gimnasio para validar tu alta."
              required
            >
              <Input
                id="portalPassword"
                type="password"
                autoComplete="off"
                {...register('portalPassword', { required: 'Ingresá la contraseña del gimnasio' })}
              />
            </Field>

            <Field
              label="Tu contraseña"
              htmlFor="password"
              error={errors.password?.message}
              hint="Mínimo 8 caracteres."
              required
            >
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                {...register('password', {
                  required: 'Elegí una contraseña',
                  minLength: { value: 8, message: 'Mínimo 8 caracteres' },
                })}
              />
            </Field>

            <Alert variant="info">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-4 w-4" />
                El gimnasio valida tu alta con su contraseña única.
              </span>
            </Alert>

            <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
              <UserPlus className="h-4 w-4" />
              {mutation.isPending ? 'Creando cuenta…' : 'Crear cuenta'}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">
            ¿Ya tenés cuenta?{' '}
            <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
              Ingresá
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
