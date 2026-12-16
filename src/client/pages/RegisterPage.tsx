import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Field, Input } from '../components/ui';
import { BrandMark } from '../components/Brand';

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
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="gym-brand-bg relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div className="gym-brand-grid pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -right-20 top-20 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <BrandMark size="lg" tone="dark" className="h-14 w-14 rounded-2xl" />
          <div>
            <p className="text-2xl font-extrabold uppercase tracking-[0.18em] text-white">
              Herrt <span className="text-emerald-400">Fit</span>
            </p>
            <p className="mt-1 text-xs font-medium uppercase tracking-[0.24em] text-slate-400">
              Portal de socios
            </p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-emerald-400">
            Alta de cuenta
          </p>
          <h2 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-white">
            Empezá a entrenar
            <span className="block text-slate-300">con tu cuenta propia.</span>
          </h2>
          <p className="mt-6 text-base leading-relaxed text-slate-400">
            Creá tu acceso para ver rutinas, eventos y seguimiento. El gimnasio valida tu alta con
            una contraseña única.
          </p>
          <div className="mt-10 space-y-4 text-sm text-slate-300">
            {[
              'Usá el código del gimnasio que te entregaron.',
              'Completá tus datos tal como están registrados.',
              'Elegí una contraseña personal para ingresar.',
            ].map((item, i) => (
              <div key={item} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-[11px] font-semibold text-emerald-300 ring-1 ring-white/10">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{item}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs uppercase tracking-[0.2em] text-slate-500">{gymName}</p>
      </div>

      <div className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-lg">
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
                Registro
              </p>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.7rem]">
                Crear cuenta de socio
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Pedile al gimnasio la contraseña de alta. Con ese dato creás tu cuenta y accedés a
                tus rutinas.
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
                  placeholder="tu@email.com"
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

            <div className="mt-6 border-t border-slate-200 pt-5">
              <p className="text-center text-sm text-slate-500">
                ¿Ya tenés cuenta?{' '}
                <Link to="/login" className="inline-flex items-center gap-1 font-semibold text-slate-900 underline-offset-4 hover:underline">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Ingresá
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
