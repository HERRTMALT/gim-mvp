import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Building2, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/utils';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Select,
} from '../components/ui';

type Gym = {
  id: number;
  name: string;
  slug: string;
  status: string;
  plan: string;
  member_portal_enabled: boolean;
  created_at: string;
};

type Admin = {
  id: number;
  email: string;
  gym_id: number;
  status: string;
  gym_name: string | null;
  created_at: string;
};

type AdminValues = { email: string; password: string; gymId: string };

export function GeneralPage() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();

  const gymsQuery = useQuery({
    queryKey: ['general-gyms'],
    queryFn: () => api<{ gyms: Gym[] }>('/general/gyms'),
  });
  const adminsQuery = useQuery({
    queryKey: ['general-admins'],
    queryFn: () => api<{ admins: Admin[] }>('/general/admins'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdminValues>({ defaultValues: { email: '', password: '', gymId: '' } });

  const mutation = useMutation({
    mutationFn: (values: AdminValues) =>
      api('/general/admins', {
        method: 'POST',
        body: {
          email: values.email,
          password: values.password,
          gymId: Number(values.gymId),
        },
      }),
    onSuccess: () => {
      toast.success('Admin creado');
      reset();
      void queryClient.invalidateQueries({ queryKey: ['general-admins'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const gyms = gymsQuery.data?.gyms ?? [];
  const admins = adminsQuery.data?.admins ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold leading-tight text-slate-900">Panel general</p>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" /> Salir
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <PageHeader
          title="Gimnasios y administradores"
          description="Solo el admin general puede crear cuentas de gim-admin."
        />

        {gymsQuery.error && (
          <Alert variant="danger" title="No pudimos cargar los gimnasios">
            {getErrorMessage(gymsQuery.error)}
          </Alert>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <Card>
            <CardHeader className="flex-row items-center gap-2">
              <UserPlus className="h-5 w-5 text-emerald-600" />
              <CardTitle>Nuevo gim-admin</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <form
                className="space-y-4"
                onSubmit={handleSubmit((values) => mutation.mutate(values))}
                noValidate
              >
                <Field label="Email" htmlFor="admin-email" error={errors.email?.message} required>
                  <Input
                    id="admin-email"
                    type="email"
                    autoComplete="off"
                    {...register('email', { required: 'Ingresá el email' })}
                  />
                </Field>
                <Field
                  label="Contraseña inicial"
                  htmlFor="admin-password"
                  error={errors.password?.message}
                  hint="Mínimo 8 caracteres."
                  required
                >
                  <Input
                    id="admin-password"
                    type="password"
                    autoComplete="new-password"
                    {...register('password', {
                      required: 'Elegí una contraseña',
                      minLength: { value: 8, message: 'Mínimo 8 caracteres' },
                    })}
                  />
                </Field>
                <Field label="Gimnasio" htmlFor="admin-gym" error={errors.gymId?.message} required>
                  <Select
                    id="admin-gym"
                    {...register('gymId', { required: 'Elegí un gimnasio' })}
                  >
                    <option value="">Elegí un gimnasio</option>
                    {gyms.map((gym) => (
                      <option key={gym.id} value={gym.id}>
                        {gym.name} ({gym.slug})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button type="submit" className="w-full" disabled={mutation.isPending || gyms.length === 0}>
                  <UserPlus className="h-4 w-4" />
                  {mutation.isPending ? 'Creando…' : 'Crear admin'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader className="flex-row items-center gap-2">
                <Building2 className="h-5 w-5 text-emerald-600" />
                <CardTitle>Gimnasios</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {gymsQuery.isLoading ? (
                  <LoadingBlock label="Cargando gimnasios…" />
                ) : gyms.length === 0 ? (
                  <p className="text-sm text-slate-500">No hay gimnasios cargados.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {gyms.map((gym) => (
                      <li key={gym.id} className="flex items-center justify-between gap-3 py-3">
                        <div>
                          <p className="font-medium text-slate-800">{gym.name}</p>
                          <p className="text-xs text-slate-500">{gym.slug}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={gym.member_portal_enabled ? 'success' : 'neutral'}>
                            {gym.member_portal_enabled ? 'Portal activo' : 'Portal cerrado'}
                          </Badge>
                          <Badge variant="neutral">{gym.status}</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Administradores</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {adminsQuery.isLoading ? (
                  <LoadingBlock label="Cargando administradores…" />
                ) : admins.length === 0 ? (
                  <p className="text-sm text-slate-500">Todavía no hay gim-admins.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {admins.map((admin) => (
                      <li key={admin.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-800">{admin.email}</p>
                          <p className="text-xs text-slate-500">
                            {admin.gym_name ?? `Gimnasio ${admin.gym_id}`} · alta{' '}
                            {formatDate(admin.created_at)}
                          </p>
                        </div>
                        <Badge variant={admin.status === 'active' ? 'success' : 'warning'}>
                          {admin.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
