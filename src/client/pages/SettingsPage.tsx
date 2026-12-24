import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { Check, BellRing, FileText, LogOut, Monitor, Moon, Palette, Save, Sun, Type, User, Wallet, Zap, Building2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { GymAppearance, GymReminderSettings, Member, PaymentInfo, ThemeAccent } from '../../shared/types';
import { THEME_ACCENT_LABELS } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { usePreferences, type ColorMode, type FontSize, type Motion } from '../lib/preferences';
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
  Checkbox,
  Field,
  Input,
  PageHeader,
} from '../components/ui';
import { InstallAppCard } from '../components/InstallAppButton';
import { LegalLinks } from '../components/LegalLinks';
import { LogoutConfirm } from '../components/LogoutConfirm';

const ACCENT_SWATCHES: Record<ThemeAccent, string> = {
  emerald: '#10b981',
  teal: '#0d9488',
  cyan: '#0891b2',
  blue: '#2563eb',
  indigo: '#4f46e5',
  violet: '#7c3aed',
  rose: '#e11d48',
  orange: '#ea580c',
  amber: '#d97706',
  slate: '#475569',
};

const ACCENTS = Object.keys(ACCENT_SWATCHES) as ThemeAccent[];

const MODE_OPTIONS: { value: ColorMode; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

const FONT_OPTIONS: { value: FontSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Grande' },
];

const MOTION_OPTIONS: { value: Motion; label: string }[] = [
  { value: 'normal', label: 'Normales' },
  { value: 'reduced', label: 'Reducidas' },
];

export function SettingsPage() {
  const { gymTheme, gymAdminName, gymName, applyGymAppearance, user, logout, retryAuth } = useAuth();
  const navigate = useNavigate();
  const { mode, setMode, contrast, setContrast, fontSize, setFontSize, motion, setMotion } =
    usePreferences();
  const queryClient = useQueryClient();
  const [adminName, setAdminName] = useState(gymAdminName);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const isAdmin = user?.role === 'admin';
  const isMember = user?.role === 'member';
  const offline = useOfflineMode();

  useEffect(() => {
    setAdminName(gymAdminName);
  }, [gymAdminName]);

  const appearanceMutation = useMutation({
    mutationFn: (input: { themeAccent?: ThemeAccent; adminDisplayName?: string }) =>
      api<GymAppearance>('/gym/appearance', { method: 'PUT', body: input }),
    onSuccess: (data) => {
      applyGymAppearance(data);
      setAdminName(data.adminDisplayName);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const remindersQuery = useQuery({
    queryKey: ['gym-reminders'],
    queryFn: () => api<GymReminderSettings>('/gym/reminders'),
    enabled: isAdmin,
  });
  const [reminders, setReminders] = useState<GymReminderSettings>({ enabled: true, daysBefore: 3 });
  useEffect(() => {
    if (remindersQuery.data) setReminders(remindersQuery.data);
  }, [remindersQuery.data]);

  const remindersMutation = useMutation({
    mutationFn: (input: GymReminderSettings) =>
      api<GymReminderSettings>('/gym/reminders', { method: 'PUT', body: input }),
    onSuccess: (data) => {
      setReminders(data);
      toast.success('Recordatorios actualizados');
      void queryClient.invalidateQueries({ queryKey: ['gym-reminders'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const profileQuery = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => api<{ profile: Member }>('/me/profile'),
    enabled: isMember,
  });
  const [profileForm, setProfileForm] = useState({ firstName: '', lastName: '', phone: '', dni: '' });
  useEffect(() => {
    const p = profileQuery.data?.profile;
    if (p) setProfileForm({ firstName: p.firstName, lastName: p.lastName, phone: p.phone ?? '', dni: p.dni ?? '' });
  }, [profileQuery.data]);

  const profileMutation = useMutation({
    mutationFn: (input: typeof profileForm) => api<{ profile: Member }>('/me/profile', { method: 'PATCH', body: input }),
    onSuccess: () => { toast.success('Datos actualizados'); void queryClient.invalidateQueries({ queryKey: ['me-profile'] }); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const leaveMutation = useMutation({
    mutationFn: () => api<{ ok: true }>('/me/leave-gym', { method: 'POST' }),
    onSuccess: async () => {
      toast.success('Te diste de baja del gimnasio.');
      await retryAuth();
      navigate('/portal/elegir-gimnasio', { replace: true });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const deleteMutation = useMutation({
    mutationFn: () =>
      api<{ ok: true }>('/me/account', {
        method: 'DELETE',
        body: { password: deletePassword },
      }),
    onSuccess: async () => {
      toast.success('Tu cuenta fue eliminada.');
      await logout();
      navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const gymPaymentInfoQuery = useQuery({
    queryKey: ['gym-payment-info'],
    queryFn: () => api<PaymentInfo>('/gym/payment-info'),
    enabled: isAdmin,
  });
  const platformPaymentInfoQuery = useQuery({
    queryKey: ['platform-payment-info-admin-view'],
    queryFn: () => api<PaymentInfo>('/gym/platform-payment-info'),
    enabled: isAdmin,
  });
  const gymPaymentForm = useForm<PaymentInfo>({ defaultValues: { alias: '', cbu: '', holder: '', notes: '' } });
  useEffect(() => { if (gymPaymentInfoQuery.data) gymPaymentForm.reset(gymPaymentInfoQuery.data); }, [gymPaymentInfoQuery.data]);
  const saveGymPaymentInfo = useMutation({
    mutationFn: (values: PaymentInfo) => api('/gym/payment-info', { method: 'PUT', body: values }),
    onSuccess: () => { toast.success('Datos de transferencia guardados'); void queryClient.invalidateQueries({ queryKey: ['gym-payment-info'] }); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ajustes"
        description={isAdmin ? 'Personalizá cómo se ve el panel y el portal de tus socios.' : 'Preferencias de tu cuenta y de este dispositivo.'}
      />

      {isMember && offline && (
        <Alert variant="warning" title="Sin conexión">
          Podés consultar tus datos guardados, pero no editarlos, cambiar de gimnasio ni eliminar tu
          cuenta hasta recuperar internet.
        </Alert>
      )}

      {isAdmin && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Palette className="h-5 w-5 text-emerald-600" />
            <CardTitle>Color del gimnasio</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Este acento se aplica al panel del gim-admin y al portal de los socios. Se guarda en el gimnasio.
          </CardDescription>
          <CardContent className="space-y-3 pt-4">
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((accent) => {
                const selected = gymTheme === accent;
                return (
                  <button
                    key={accent}
                    type="button"
                    aria-pressed={selected}
                    disabled={appearanceMutation.isPending}
                    onClick={() => { if (!selected) appearanceMutation.mutate({ themeAccent: accent }); }}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition disabled:opacity-60',
                      selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    <span className="h-4 w-4 rounded-full ring-2 ring-white/70" style={{ backgroundColor: ACCENT_SWATCHES[accent] }} />
                    {THEME_ACCENT_LABELS[accent]}
                    {selected && <Check className="h-4 w-4" />}
                  </button>
                );
              })}
            </div>
            {appearanceMutation.isPending && <p className="text-xs text-slate-500">Guardando color…</p>}
          </CardContent>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <User className="h-5 w-5 text-emerald-600" />
            <CardTitle>Nombre del administrador</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Nombre visible en el saludo del panel. Vacío = nombre del gimnasio.
          </CardDescription>
          <CardContent className="space-y-4 pt-4">
            <Field label="Nombre visible" htmlFor="admin-display-name">
              <Input id="admin-display-name" value={adminName} maxLength={80} placeholder="Ej.: Gimnasio Central" onChange={(event) => setAdminName(event.target.value)} />
            </Field>
            <Button onClick={() => appearanceMutation.mutate({ adminDisplayName: adminName })} disabled={appearanceMutation.isPending || adminName.trim() === gymAdminName.trim()}>
              <Save className="h-4 w-4" />{appearanceMutation.isPending ? 'Guardando…' : 'Guardar nombre'}
            </Button>
          </CardContent>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-600" />
            <CardTitle>Pagos por transferencia</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Datos para que tus socios te paguen la cuota por transferencia. Se muestran en el portal del socio. No hay cobro automático.
          </CardDescription>
          <CardContent className="space-y-6 pt-4">
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={gymPaymentForm.handleSubmit((v) => saveGymPaymentInfo.mutate(v))}>
              <Field label="Alias" htmlFor="gym-alias"><Input id="gym-alias" {...gymPaymentForm.register('alias')} /></Field>
              <Field label="CBU / CVU" htmlFor="gym-cbu"><Input id="gym-cbu" {...gymPaymentForm.register('cbu')} /></Field>
              <Field label="Titular" htmlFor="gym-holder"><Input id="gym-holder" {...gymPaymentForm.register('holder')} /></Field>
              <Field label="Notas" htmlFor="gym-notes"><Input id="gym-notes" {...gymPaymentForm.register('notes')} placeholder="Ej. Banco, horario, enviar comprobante" /></Field>
              <div className="sm:col-span-2"><Button type="submit" disabled={saveGymPaymentInfo.isPending}><Save className="h-4 w-4" />{saveGymPaymentInfo.isPending ? 'Guardando…' : 'Guardar datos para socios'}</Button></div>
            </form>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-medium text-slate-800">Datos para pagar tu mensualidad del sistema</p>
              <p className="mt-1 text-xs text-slate-500">Los define la plataforma. Transferí a estos datos y avisale al administrador.</p>
              {platformPaymentInfoQuery.data && (platformPaymentInfoQuery.data.alias || platformPaymentInfoQuery.data.cbu || platformPaymentInfoQuery.data.holder || platformPaymentInfoQuery.data.notes) ? (
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  {platformPaymentInfoQuery.data.alias && <div><dt className="text-xs text-slate-500">Alias</dt><dd className="font-medium text-slate-800">{platformPaymentInfoQuery.data.alias}</dd></div>}
                  {platformPaymentInfoQuery.data.cbu && <div><dt className="text-xs text-slate-500">CBU/CVU</dt><dd className="font-medium break-all text-slate-800">{platformPaymentInfoQuery.data.cbu}</dd></div>}
                  {platformPaymentInfoQuery.data.holder && <div><dt className="text-xs text-slate-500">Titular</dt><dd className="font-medium text-slate-800">{platformPaymentInfoQuery.data.holder}</dd></div>}
                  {platformPaymentInfoQuery.data.notes && <div><dt className="text-xs text-slate-500">Notas</dt><dd className="text-slate-700">{platformPaymentInfoQuery.data.notes}</dd></div>}
                </dl>
              ) : (
                <p className="mt-2 text-sm text-slate-500">La plataforma todavía no cargó datos de transferencia.</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <BellRing className="h-5 w-5 text-emerald-600" />
            <CardTitle>Recordatorios de cuota</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Aviso automático por email a los socios cuya cuota está por vencer. El cron corre una vez
            al día y no repite el aviso del mismo día.
          </CardDescription>
          <CardContent className="space-y-4 pt-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-700">Enviar recordatorios</p>
                <p className="text-xs text-slate-500">Solo a socios con email cargado.</p>
              </div>
              <Checkbox
                checked={reminders.enabled}
                onChange={(event) =>
                  setReminders((current) => ({ ...current, enabled: event.target.checked }))
                }
                aria-label="Activar recordatorios de cuota"
              />
            </div>
            <Field label="Avisar con anticipación" htmlFor="reminder-days">
              <Input
                id="reminder-days"
                type="number"
                min={1}
                max={30}
                value={reminders.daysBefore}
                onChange={(event) =>
                  setReminders((current) => ({
                    ...current,
                    daysBefore: Number(event.target.value),
                  }))
                }
              />
            </Field>
            <Button
              onClick={() => remindersMutation.mutate(reminders)}
              disabled={
                remindersMutation.isPending ||
                !Number.isInteger(reminders.daysBefore) ||
                reminders.daysBefore < 1 ||
                reminders.daysBefore > 30
              }
            >
              <Save className="h-4 w-4" />
              {remindersMutation.isPending ? 'Guardando…' : 'Guardar recordatorios'}
            </Button>
          </CardContent>
        </Card>
      )}

      {isMember && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <User className="h-5 w-5 text-emerald-600" />
            <CardTitle>Mis datos</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">Actualizá tu nombre y datos de contacto.</CardDescription>
          <CardContent className="space-y-4 pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="p-first"><Input id="p-first" value={profileForm.firstName} onChange={(e) => setProfileForm((c) => ({ ...c, firstName: e.target.value }))} /></Field>
              <Field label="Apellido" htmlFor="p-last"><Input id="p-last" value={profileForm.lastName} onChange={(e) => setProfileForm((c) => ({ ...c, lastName: e.target.value }))} /></Field>
              <Field label="Teléfono" htmlFor="p-phone"><Input id="p-phone" value={profileForm.phone} onChange={(e) => setProfileForm((c) => ({ ...c, phone: e.target.value }))} /></Field>
              <Field label="DNI" htmlFor="p-dni"><Input id="p-dni" value={profileForm.dni} onChange={(e) => setProfileForm((c) => ({ ...c, dni: e.target.value }))} /></Field>
            </div>
            <Button onClick={() => profileMutation.mutate(profileForm)} disabled={offline || profileMutation.isPending || !profileForm.firstName.trim() || !profileForm.lastName.trim()}>
              <Save className="h-4 w-4" />{profileMutation.isPending ? 'Guardando…' : 'Guardar datos'}
            </Button>
          </CardContent>
        </Card>
      )}

      {isMember && user?.gymId !== null && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-600" />
            <CardTitle>Mi gimnasio</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Estás en {gymName}. Para cambiarte de gimnasio, primero date de baja y después elegí
            otro. Si todavía no tenés cuota ni rutinas registradas, podés salir sin más; si ya
            tenés, necesitás la cuota vigente.
          </CardDescription>
          <CardContent className="space-y-4 pt-4">
            <Button
              variant="danger"
              onClick={() => {
                if (window.confirm('¿Darte de baja del gimnasio? Tu ficha queda archivada con el historial.')) {
                  leaveMutation.mutate();
                }
              }}
              disabled={offline || leaveMutation.isPending}
            >
              {leaveMutation.isPending ? 'Dándote de baja…' : 'Darme de baja'}
            </Button>
          </CardContent>
        </Card>
      )}

      {isMember && user?.gymId === null && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-600" />
            <CardTitle>Elegí tu gimnasio</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Todavía no pertenecés a un gimnasio. Elegí uno para ver tus rutinas, eventos y
            entrenamiento.
          </CardDescription>
          <CardContent className="pt-4">
            <Button onClick={() => navigate('/portal/elegir-gimnasio')}>Elegir gimnasio</Button>
          </CardContent>
        </Card>
      )}

      {isMember && user?.gymId === null && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <Trash2 className="h-5 w-5 text-rose-600" />
            <CardTitle>Eliminar mi cuenta</CardTitle>
          </CardHeader>
          <CardDescription className="px-5 pt-2 sm:px-6">
            Borra tu acceso. La ficha archivada del gimnasio y su historial se conservan. Esta
            acción no se puede deshacer.
          </CardDescription>
          <CardContent className="space-y-4 pt-4">
            <Field label="Contraseña actual" htmlFor="delete-password">
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
              />
            </Field>
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(event) => setDeleteConfirmed(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-600"
              />
              Entiendo que elimino mi cuenta y no podré volver a ingresar con este email.
            </label>
            <Button
              variant="danger"
              onClick={() => deleteMutation.mutate()}
              disabled={offline || deleteMutation.isPending || !deletePassword || !deleteConfirmed}
            >
              <Trash2 className="h-4 w-4" />
              {deleteMutation.isPending ? 'Eliminando…' : 'Eliminar cuenta'}
            </Button>
          </CardContent>
        </Card>
      )}

      <InstallAppCard />

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <Monitor className="h-5 w-5 text-emerald-600" />
          <CardTitle>Preferencias de este dispositivo</CardTitle>
        </CardHeader>
        <CardDescription className="px-5 pt-2 sm:px-6">
          El modo, el contraste, el texto y el movimiento no se comparten: cada navegador guarda los
          suyos.
        </CardDescription>
        <CardContent className="space-y-6 pt-4">
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Modo de color</p>
            <div className="flex flex-wrap gap-2">
              {MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setMode(option.value)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
                      selected
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-700">Alto contraste</p>
              <p className="text-xs text-slate-500">
                Refuerza textos y bordes para lectura con poca luz.
              </p>
            </div>
            <Checkbox
              checked={contrast === 'high'}
              onChange={(event) => setContrast(event.target.checked ? 'high' : 'normal')}
              aria-label="Activar alto contraste"
            />
          </div>

          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <Type className="h-4 w-4" /> Tamaño del texto
            </p>
            <div className="flex flex-wrap gap-2">
              {FONT_OPTIONS.map((option) => {
                const selected = fontSize === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFontSize(option.value)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-sm font-medium transition',
                      selected
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <Zap className="h-4 w-4" /> Animaciones
            </p>
            <div className="flex flex-wrap gap-2">
              {MOTION_OPTIONS.map((option) => {
                const selected = motion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setMotion(option.value)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-sm font-medium transition',
                      selected
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">Reducidas desactiva transiciones y animaciones.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <FileText className="h-5 w-5 text-emerald-600" />
          <CardTitle>Información legal</CardTitle>
        </CardHeader>
        <CardDescription className="px-5 pt-2 sm:px-6">
          {isMember
            ? 'Términos y privacidad del portal de socios.'
            : isAdmin
              ? 'Términos y privacidad del servicio para tu gimnasio.'
              : 'Términos y privacidad de la plataforma y los gimnasios.'}
        </CardDescription>
        <CardContent className="pt-4">
          <LegalLinks
            audience={isMember ? 'socios' : 'gimnasios'}
            className="text-sm text-slate-600"
          />
        </CardContent>
      </Card>

      <Card className={isAdmin ? 'lg:hidden' : ''}>
        <CardHeader>
          <CardTitle>Sesión</CardTitle>
          <CardDescription>{isAdmin ? 'En celular el cierre de sesión vive acá para no ocupar el header.' : 'Cerrá tu sesión en este dispositivo.'}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => setLogoutOpen(true)}>
            <LogOut className="h-4 w-4" /> Cerrar sesión
          </Button>
        </CardContent>
      </Card>

      <LogoutConfirm open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </div>
  );
}
