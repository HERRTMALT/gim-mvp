import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import type { GymUserAccount } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/utils';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

type UpdateBody = { status?: 'active' | 'disabled'; mustChangePassword?: boolean };

export function AccountsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['gym-users'],
    queryFn: () => api<{ users: GymUserAccount[] }>('/gym/users'),
  });

  const mutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdateBody }) =>
      api(`/gym/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      toast.success('Cuenta actualizada');
      void queryClient.invalidateQueries({ queryKey: ['gym-users'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const users = query.data?.users ?? [];

  function disable(user: GymUserAccount) {
    if (!window.confirm(`¿Deshabilitar la cuenta de ${user.firstName} ${user.lastName}?`)) return;
    mutation.mutate({ id: user.id, body: { status: 'disabled' } });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cuentas de socios"
        description="Habilitá cuentas del portal, cortá accesos y forzá un cambio de contraseña."
      />

      {query.error && (
        <Alert variant="danger" title="No pudimos cargar las cuentas">
          {getErrorMessage(query.error)}
        </Alert>
      )}

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <CardTitle>Cuentas del gimnasio</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {query.isLoading ? (
            <LoadingBlock label="Cargando cuentas…" />
          ) : users.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="Todavía no hay cuentas de socios"
              description="Se crean cuando un socio se registra en el portal."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {users.map((user) => {
                const busy = mutation.isPending && mutation.variables?.id === user.id;
                return (
                  <li
                    key={user.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar firstName={user.firstName} lastName={user.lastName} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800" title={`${user.lastName}, ${user.firstName}`}>
                          {user.lastName}, {user.firstName}
                        </p>
                        <p className="truncate text-xs text-slate-500">{user.email}</p>
                        <p className="text-xs text-slate-400">
                          Último ingreso: {formatDate(user.lastLoginAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={user.status === 'active' ? 'success' : 'neutral'}>
                        {user.status === 'active' ? 'Activa' : 'Deshabilitada'}
                      </Badge>
                      {user.mustChangePassword && <Badge variant="warning">Cambio pendiente</Badge>}

                      {user.status === 'active' ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => disable(user)}
                        >
                          <UserX className="h-4 w-4" /> Deshabilitar
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            mutation.mutate({ id: user.id, body: { status: 'active' } })
                          }
                        >
                          <UserCheck className="h-4 w-4" /> Reactivar
                        </Button>
                      )}

                      <Button
                        variant={user.mustChangePassword ? 'ghost' : 'outline'}
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          mutation.mutate({
                            id: user.id,
                            body: { mustChangePassword: !user.mustChangePassword },
                          })
                        }
                      >
                        <KeyRound className="h-4 w-4" />
                        {user.mustChangePassword ? 'Quitar obligación' : 'Forzar cambio'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
