import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Alert, Button, Card, Field, Input } from '../components/ui';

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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Recuperar contraseña</h1>
        <p className="mt-1 text-sm text-slate-500">
          Ingresá tu email y te enviamos un enlace para crear una contraseña nueva.
        </p>

        {sent ? (
          <div className="mt-6 space-y-4">
            <Alert variant="success" title="Revisá tu email">
              Si el email está registrado, vas a recibir un enlace que vence en 1 hora.
            </Alert>
            <Link
              to="/login"
              className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800"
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
              className="block text-center text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Volver al ingreso
            </Link>
          </form>
        )}
      </Card>
    </div>
  );
}
