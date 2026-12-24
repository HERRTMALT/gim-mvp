import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Check } from 'lucide-react';
import { toast } from 'sonner';
import type { AvailableGym } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useOfflineMode } from '../lib/use-offline';
import { cn } from '../lib/utils';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

export function MemberGymPickerPage() {
  const { user, retryAuth } = useAuth();
  const offline = useOfflineMode();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<number | null>(null);
  const [password, setPassword] = useState('');

  const gymsQuery = useQuery({
    queryKey: ['me-gyms'],
    queryFn: () => api<{ gyms: AvailableGym[] }>('/me/gyms'),
  });

  const joinMutation = useMutation({
    mutationFn: () =>
      api<{ ok: true; gymName: string }>('/me/join-gym', {
        method: 'POST',
        body: { gymId: selected, portalPassword: password },
      }),
    onSuccess: async (data) => {
      toast.success(`Te uniste a ${data.gymName}`);
      await retryAuth();
      navigate('/portal', { replace: true });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (user?.gymId !== null && user?.gymId !== undefined) {
    return <Navigate to="/portal" replace />;
  }

  if (offline) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Elegí tu gimnasio"
          description="Tu cuenta ya existe. Elegí el gimnasio al que pertenecés e ingresá la contraseña que te dieron."
        />
        <Alert variant="warning" title="Sin conexión">
          Necesitás internet para elegir o cambiar de gimnasio.
        </Alert>
      </div>
    );
  }

  if (!gymsQuery.data && gymsQuery.isLoading) return <LoadingBlock label="Buscando gimnasios…" />;

  if (gymsQuery.error && !gymsQuery.data) {
    return (
      <Alert variant="danger" title="No pudimos cargar los gimnasios">
        {getErrorMessage(gymsQuery.error)}
      </Alert>
    );
  }

  const gyms = gymsQuery.data?.gyms ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Elegí tu gimnasio"
        description="Tu cuenta ya existe. Elegí el gimnasio al que pertenecés e ingresá la contraseña que te dieron."
      />

      {gyms.length === 0 ? (
        <Alert variant="warning" title="No hay gimnasios disponibles">
          Ningún gimnasio tiene el portal de socios habilitado. Pedile al gimnasio que active el
          alta de socios.
        </Alert>
      ) : (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-600" />
            <CardTitle>Gimnasios disponibles</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Elegí uno. Si ya tenías una ficha en ese gimnasio, se vincula sin duplicarla.
          </CardDescription>
          <CardContent className="space-y-4 pt-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {gyms.map((gym) => {
                const active = selected === gym.id;
                return (
                  <button
                    key={gym.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelected(gym.id)}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition',
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                    )}
                  >
                    <span className="truncate">{gym.name}</span>
                    {active && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <Field
              label="Contraseña del gimnasio"
              htmlFor="portal-password"
              hint="Es la contraseña única que entrega el gimnasio para validar el alta."
            >
              <Input
                id="portal-password"
                type="password"
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            <Button
              onClick={() => joinMutation.mutate()}
              disabled={offline || joinMutation.isPending || selected === null || !password}
            >
              <ArrowRight className="h-4 w-4" />
              {joinMutation.isPending ? 'Uniéndome…' : 'Unirme al gimnasio'}
            </Button>
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-slate-500">
        Podés editar tus datos o eliminar tu cuenta desde{' '}
        <button
          type="button"
          className="font-semibold text-slate-900 underline-offset-4 hover:underline"
          onClick={() => navigate('/portal/ajustes')}
        >
          Ajustes
        </button>
        .
      </p>
    </div>
  );
}
