import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import {
  Alert,
  Badge,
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

type PortalSettings = { slug: string; plan: 'basic' | 'premium'; enabled: boolean; hasPassword: boolean };

export function PortalSettingsPage() {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const settingsQuery = useQuery({
    queryKey: ['gym-portal'],
    queryFn: () => api<PortalSettings>('/gym/portal'),
  });

  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (settingsQuery.data) setEnabled(settingsQuery.data.enabled);
  }, [settingsQuery.data]);

  const mutation = useMutation({
    mutationFn: () =>
      api<PortalSettings>('/gym/portal', {
        method: 'PUT',
        body: { enabled, password: password || undefined },
      }),
    onSuccess: (data) => {
      toast.success('Portal de socios actualizado');
      setPassword('');
      queryClient.setQueryData(['gym-portal'], data);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (settingsQuery.isLoading) return <LoadingBlock label="Cargando portal…" />;

  if (settingsQuery.error || !settingsQuery.data) {
    return (
      <Alert variant="danger" title="No pudimos cargar la configuración">
        {getErrorMessage(settingsQuery.error)}
      </Alert>
    );
  }

  const settings = settingsQuery.data;
  const registerUrl = settings.slug
    ? `${window.location.origin}/register?gym=${encodeURIComponent(settings.slug)}`
    : '';

  async function copyRegisterUrl() {
    if (!registerUrl) return;
    try {
      await navigator.clipboard.writeText(registerUrl);
      toast.success('Enlace de alta copiado');
    } catch {
      toast.error('No pudimos copiar el enlace');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Portal de socios"
        description="Definí la contraseña única que valida el alta de socios y habilitá su acceso."
      />

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <CardTitle>Alta de socios</CardTitle>
          <Badge variant={settings.enabled ? 'success' : 'neutral'}>
            {settings.enabled ? 'Habilitado' : 'Deshabilitado'}
          </Badge>
          <Badge variant={settings.plan === 'premium' ? 'success' : 'warning'}>{settings.plan}</Badge>
        </CardHeader>
        {settings.plan === 'basic' && (
          <Alert variant="warning" title="Plan Basic">
            El portal de socios está disponible en el plan Premium. Pedí la actualización para habilitarlo.
          </Alert>
        )}
        <CardDescription className="px-5 pt-2 sm:px-6">
          Los socios crean su cuenta desde la pantalla pública y validan el alta con esta
          contraseña. Cambiala sin afectar a las cuentas ya creadas.
        </CardDescription>
        <CardContent className="space-y-4 pt-4">
          <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Permitir que los socios creen su cuenta
          </label>

          <Field
            label="Contraseña del gimnasio"
            htmlFor="portal-password"
            hint={
              settings.hasPassword
                ? 'Dejá vacío para mantener la contraseña actual.'
                : 'Todavía no hay una contraseña definida.'
            }
          >
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="portal-password"
                type="password"
                autoComplete="new-password"
                className="pl-9"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 8 caracteres"
              />
            </div>
          </Field>

          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || (enabled && !settings.hasPassword && password.length < 8)}
          >
            <Save className="h-4 w-4" />
            {mutation.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Button>

          {settings.slug && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900">
                    Código del gimnasio: <code className="font-mono text-xs">{settings.slug}</code>
                  </p>
                  <p className="mt-1 break-all text-xs text-slate-500">{registerUrl}</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={copyRegisterUrl}>
                  <Copy className="h-4 w-4" />
                  Copiar enlace
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
