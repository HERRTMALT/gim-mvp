import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Alert, Button, Card, Field, Input } from '../components/ui';
import { BrandMark } from '../components/Brand';
import { LegalLinks } from '../components/LegalLinks';

type Values = { email: string };

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ defaultValues: { email: '' } });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      api('/auth/password-reset', { method: 'POST', body: values }),
    onSuccess: () => setSent(true),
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
            <p className="text-xs font-medium tracking-wide text-slate-400">Recuperación de acceso</p>
          </div>
        </div>
        <Card className="p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">Seguridad</p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">Recuperar contraseña</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Ingresá tu email y te enviamos un enlace para crear una contraseña nueva.
          </p>

        {sent ? (
          <div className="mt-6 space-y-4">
            <Alert variant="success" title="Revisá tu email">
              Si el email está registrado, vas a recibir un enlace que vence en 1 hora.
            </Alert>
            <Link
              to="/login"
              className="block text-center text-sm font-semibold text-slate-900 underline-offset-4 hover:underline"
            >
              Volver al ingreso
            </Link>
          </div>
        ) : (
          <form
            className="mt-6 space-y-4"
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
                  {...register('email', { required: 'Ingresá tu email' })}
                />
              </div>
            </Field>

            {mutation.error && (
              <Alert variant="danger">{getErrorMessage(mutation.error)}</Alert>
            )}

            <Button type="submit" className="w-full" disabled={mutation.isPending}>
              {mutation.isPending ? 'Enviando…' : 'Enviar enlace'}
            </Button>

            <Link
              to="/login"
              className="block text-center text-sm font-semibold text-slate-900 underline-offset-4 hover:underline"
            >
              Volver al ingreso
            </Link>
          </form>
        )}
        </Card>
        <p className="mt-6 text-center">
          <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Volver al ingreso
          </Link>
        </p>
        <div className="mt-3 flex justify-center text-xs text-slate-300">
          <LegalLinks audience="public" />
        </div>
      </div>
    </div>
  );
}
