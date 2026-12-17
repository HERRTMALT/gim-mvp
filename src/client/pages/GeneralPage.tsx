import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Building2, Pencil, Plus, RefreshCw, UserPlus, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import type { PaymentInfo } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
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
  Modal,
  PageHeader,
  Select,
} from '../components/ui';

type Gym = {
  id: number;
  name: string;
  slug: string;
  status: 'trial' | 'active' | 'suspended';
  plan: 'basic' | 'premium';
  member_portal_enabled: boolean;
  monthly_price_cents: number;
  paid_until: string | null;
  grace_days: number;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  notes: string;
  active_members: number;
  expiring_soon: number;
  created_at: string;
};

function billingState(gym: Gym): { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (gym.status === 'suspended') return { label: 'Suspendido', variant: 'danger' };
  if (!gym.paid_until || gym.monthly_price_cents <= 0) return { label: 'Sin cobro', variant: 'neutral' };
  const today = new Date().toISOString().slice(0, 10);
  const graceEnd = new Date(`${gym.paid_until}T00:00:00Z`);
  graceEnd.setUTCDate(graceEnd.getUTCDate() + gym.grace_days);
  const graceEndIso = graceEnd.toISOString().slice(0, 10);
  if (today > graceEndIso) return { label: 'Vencido (gracia agotada)', variant: 'danger' };
  if (today > gym.paid_until) return { label: 'En gracia', variant: 'warning' };
  const dueIn = Math.round((new Date(`${gym.paid_until}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000);
  if (dueIn <= 3) return { label: `Vence en ${dueIn}d`, variant: 'warning' };
  return { label: 'Al día', variant: 'success' };
}

type Admin = {
  id: number;
  email: string;
  gym_id: number;
  status: 'active' | 'disabled';
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  gym_name: string | null;
};

type Payment = {
  id: number;
  period_start: string;
  period_end: string;
  amount_cents: number;
  method: string;
  reference: string;
  notes: string;
  approved_at: string;
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string;
};

type AdminValues = { email: string; password: string; gymId: string };
type GymValues = {
  name: string; slug: string; plan: 'basic' | 'premium'; status: 'trial' | 'active' | 'suspended';
  monthlyPriceCents: string; graceDays: string; contactName: string; contactEmail: string; contactPhone: string; notes: string;
  adminEmail: string; adminPassword: string;
};
type PaymentValues = { periodStart: string; periodEnd: string; amountCents: string; method: string; reference: string; notes: string };
const emptyPayment: PaymentValues = { periodStart: '', periodEnd: '', amountCents: '', method: 'transfer', reference: '', notes: '' };

const emptyGym: GymValues = { name: '', slug: '', plan: 'basic', status: 'trial', monthlyPriceCents: '0', graceDays: '5', contactName: '', contactEmail: '', contactPhone: '', notes: '', adminEmail: '', adminPassword: '' };

export function GeneralPage() {
  const queryClient = useQueryClient();
  const [editingGym, setEditingGym] = useState<Gym | null>(null);
  const [creatingGym, setCreatingGym] = useState(false);
  const [paymentsGym, setPaymentsGym] = useState<Gym | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [voidingPayment, setVoidingPayment] = useState<Payment | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [adminAction, setAdminAction] = useState<Admin | null>(null);
  const [adminToDelete, setAdminToDelete] = useState<Admin | null>(null);
  const [gymToDelete, setGymToDelete] = useState<Gym | null>(null);
  const [gymSearch, setGymSearch] = useState('');
  const [gymStatusFilter, setGymStatusFilter] = useState<'all' | Gym['status']>('all');
  const [gymPlanFilter, setGymPlanFilter] = useState<'all' | Gym['plan']>('all');
  const [adminSearch, setAdminSearch] = useState('');
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | Admin['status']>('all');
  const [adminGymFilter, setAdminGymFilter] = useState('all');

  const gymsQuery = useQuery({ queryKey: ['general-gyms'], queryFn: () => api<{ gyms: Gym[] }>('/general/gyms') });
  const adminsQuery = useQuery({ queryKey: ['general-admins'], queryFn: () => api<{ admins: Admin[] }>('/general/admins') });
  type BillingRun = { evaluated: number; dueSoon: number; suspended: number; emailsSent: number; emailsFailed: number; emailsNotConfigured: number };
  const [billingRun, setBillingRun] = useState<BillingRun | null>(null);
  const paymentInfoQuery = useQuery({ queryKey: ['platform-payment-info'], queryFn: () => api<PaymentInfo>('/general/payment-info') });
  const paymentInfoForm = useForm<PaymentInfo>({ defaultValues: { alias: '', cbu: '', holder: '', notes: '' } });
  useEffect(() => { if (paymentInfoQuery.data) paymentInfoForm.reset(paymentInfoQuery.data); }, [paymentInfoQuery.data]);
  const paymentsQuery = useQuery({
    queryKey: ['general-payments', paymentsGym?.id],
    queryFn: () => api<{ payments: Payment[] }>(`/general/gyms/${paymentsGym!.id}/payments`),
    enabled: Boolean(paymentsGym),
  });

  const adminForm = useForm<AdminValues>({ defaultValues: { email: '', password: '', gymId: '' } });
  const gymForm = useForm<GymValues>({ defaultValues: emptyGym });
  const paymentForm = useForm<PaymentValues>({ defaultValues: emptyPayment });
  const adminEditForm = useForm<{ email: string; status: 'active' | 'disabled'; password: string; mustChangePassword: boolean; gymId: string }>();

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['general-gyms'] });
    void queryClient.invalidateQueries({ queryKey: ['general-admins'] });
    void queryClient.invalidateQueries({ queryKey: ['general-payments'] });
  }

  const createAdmin = useMutation({
    mutationFn: (values: AdminValues) => api('/general/admins', { method: 'POST', body: { email: values.email, password: values.password, gymId: Number(values.gymId) } }),
    onSuccess: () => { toast.success('Admin creado'); adminForm.reset(); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const saveGym = useMutation({
    mutationFn: ({ values, gymId }: { values: GymValues; gymId: number | null }) => {
      const body: Record<string, unknown> = {
        name: values.name, slug: values.slug, plan: values.plan, status: values.status,
        monthlyPriceCents: Math.round(Number(values.monthlyPriceCents || 0) * 100),
        graceDays: Number(values.graceDays || 0),
        contactName: values.contactName, contactEmail: values.contactEmail, contactPhone: values.contactPhone, notes: values.notes,
      };
      if (!gymId) {
        if (values.adminEmail.trim()) body.adminEmail = values.adminEmail.trim();
        if (values.adminPassword) body.adminPassword = values.adminPassword;
      }
      return gymId
        ? api(`/general/gyms/${gymId}`, { method: 'PATCH', body })
        : api('/general/gyms', { method: 'POST', body });
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.gymId ? 'Gimnasio actualizado' : 'Gimnasio creado');
      setEditingGym(null);
      setCreatingGym(false);
      gymForm.reset(emptyGym);
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const savePlatformPaymentInfo = useMutation({
    mutationFn: (values: PaymentInfo) =>
      api('/general/payment-info', { method: 'PUT', body: values }),
    onSuccess: () => { toast.success('Datos de transferencia guardados'); void queryClient.invalidateQueries({ queryKey: ['platform-payment-info'] }); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const runBilling = useMutation({
    mutationFn: () => api<BillingRun>('/general/billing/run', { method: 'POST' }),
    onSuccess: (result) => {
      setBillingRun(result);
      toast.success(`Cobros revisados: ${result.dueSoon} por vencer, ${result.suspended} suspendidos`);
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const setGymStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: Gym['status'] }) =>
      api(`/general/gyms/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => { toast.success('Estado actualizado'); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const saveAdmin = useMutation({
    mutationFn: (values: { email: string; status: 'active' | 'disabled'; password: string; mustChangePassword: boolean; gymId: string }) => {
      const body: Record<string, unknown> = { status: values.status, mustChangePassword: values.mustChangePassword };
      const email = values.email.trim().toLowerCase();
      if (email && email !== adminAction?.email) body.email = email;
      if (values.password.trim()) body.password = values.password;
      if (values.gymId) body.gymId = Number(values.gymId);
      return api(`/general/admins/${adminAction!.id}`, { method: 'PATCH', body });
    },
    onSuccess: () => { toast.success('Admin actualizado'); setAdminAction(null); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const addPayment = useMutation({
    mutationFn: (values: PaymentValues) =>
      api(`/general/gyms/${paymentsGym!.id}/payments`, {
        method: 'POST',
        body: { ...values, amountCents: Math.round(Number(values.amountCents || 0) * 100) },
      }),
    onSuccess: () => { toast.success('Pago registrado'); paymentForm.reset(emptyPayment); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const savePayment = useMutation({
    mutationFn: (values: PaymentValues) =>
      api(`/general/gyms/${paymentsGym!.id}/payments/${editingPayment!.id}`, {
        method: 'PATCH',
        body: { ...values, amountCents: Math.round(Number(values.amountCents || 0) * 100) },
      }),
    onSuccess: () => { toast.success('Pago actualizado'); setEditingPayment(null); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const cancelPayment = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      api(`/general/gyms/${paymentsGym!.id}/payments/${id}/void`, { method: 'POST', body: { reason } }),
    onSuccess: () => { toast.success('Pago anulado'); setVoidingPayment(null); setVoidReason(''); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteAdmin = useMutation({
    mutationFn: (id: number) => api(`/general/admins/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Administrador eliminado'); setAdminToDelete(null); setAdminAction(null); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteGym = useMutation({
    mutationFn: (id: number) => api(`/general/gyms/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Gimnasio eliminado'); setGymToDelete(null); setEditingGym(null); invalidate(); },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const gyms = gymsQuery.data?.gyms ?? [];
  const admins = adminsQuery.data?.admins ?? [];
  const dueOrOverdue = gyms.filter((g) => {
    const b = billingState(g);
    return b.variant === 'warning' || b.variant === 'danger';
  });

  const gymNeedle = gymSearch.trim().toLowerCase();
  const filteredGyms = gyms.filter((gym) => {
    if (gymStatusFilter !== 'all' && gym.status !== gymStatusFilter) return false;
    if (gymPlanFilter !== 'all' && gym.plan !== gymPlanFilter) return false;
    if (!gymNeedle) return true;
    const hay = [gym.name, gym.slug, gym.contact_name, gym.contact_email, gym.contact_phone, gym.notes].join(' ').toLowerCase();
    return hay.includes(gymNeedle);
  });

  const adminNeedle = adminSearch.trim().toLowerCase();
  const filteredAdmins = admins.filter((admin) => {
    if (adminStatusFilter !== 'all' && admin.status !== adminStatusFilter) return false;
    if (adminGymFilter !== 'all' && String(admin.gym_id) !== adminGymFilter) return false;
    if (!adminNeedle) return true;
    const hay = [admin.email, admin.gym_name ?? '', String(admin.gym_id)].join(' ').toLowerCase();
    return hay.includes(adminNeedle);
  });

  function openGym(gym?: Gym) {
    if (gym) {
      setEditingGym(gym);
      setCreatingGym(false);
      gymForm.reset({
        name: gym.name, slug: gym.slug, plan: gym.plan, status: gym.status,
        monthlyPriceCents: String(gym.monthly_price_cents / 100), graceDays: String(gym.grace_days),
        contactName: gym.contact_name, contactEmail: gym.contact_email, contactPhone: gym.contact_phone, notes: gym.notes,
        adminEmail: '', adminPassword: '',
      });
    } else {
      setEditingGym(null);
      setCreatingGym(true);
      gymForm.reset(emptyGym);
    }
  }

  function openAdmin(admin: Admin) {
    setAdminAction(admin);
    adminEditForm.reset({ email: admin.email, status: admin.status, password: '', mustChangePassword: admin.must_change_password, gymId: String(admin.gym_id) });
  }

  return (
    <div className="space-y-6">
        <PageHeader title="Gimnasios y administradores" description="Gestión de la plataforma. Sin acceso a datos de socios." />

        {gymsQuery.error && <Alert variant="danger" title="No pudimos cargar los gimnasios">{getErrorMessage(gymsQuery.error)}</Alert>}
        <Card className="min-w-0">
          <CardHeader className="flex-row items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-600" />
            <CardTitle>Datos para que te paguen (transferencia)</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <p className="mb-4 text-sm text-slate-500">Estos datos se muestran a los administradores de gimnasios para pagar la mensualidad del servicio. No hay cobro automático.</p>
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={paymentInfoForm.handleSubmit((v) => savePlatformPaymentInfo.mutate(v))}>
              <Field label="Alias" htmlFor="plat-alias"><Input id="plat-alias" {...paymentInfoForm.register('alias')} /></Field>
              <Field label="CBU / CVU" htmlFor="plat-cbu"><Input id="plat-cbu" {...paymentInfoForm.register('cbu')} /></Field>
              <Field label="Titular" htmlFor="plat-holder"><Input id="plat-holder" {...paymentInfoForm.register('holder')} /></Field>
              <Field label="Notas" htmlFor="plat-notes"><Input id="plat-notes" {...paymentInfoForm.register('notes')} placeholder="Ej. Banco, CUIT, etc." /></Field>
              <div className="sm:col-span-2"><Button type="submit" disabled={savePlatformPaymentInfo.isPending}>{savePlatformPaymentInfo.isPending ? 'Guardando…' : 'Guardar datos de pago'}</Button></div>
            </form>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Revisión de cobros</CardTitle>
              <p className="text-sm text-slate-500">Ejecuta el mismo job del cron para verificar recordatorios y suspensiones.</p>
            </div>
            <Button size="sm" variant="outline" disabled={runBilling.isPending} onClick={() => runBilling.mutate()}>
              <RefreshCw className="h-4 w-4" />{runBilling.isPending ? 'Revisando…' : 'Ejecutar ahora'}
            </Button>
          </CardHeader>
          {billingRun && (
            <CardContent className="pt-0 text-xs text-slate-600">
              Evaluados {billingRun.evaluated} · por vencer {billingRun.dueSoon} · suspendidos {billingRun.suspended} · emails {billingRun.emailsSent} enviados / {billingRun.emailsFailed} fallidos / {billingRun.emailsNotConfigured} sin proveedor
            </CardContent>
          )}
        </Card>
        {dueOrOverdue.length > 0 && (
          <Alert variant="warning" title={`Cobro: ${dueOrOverdue.length} gimnasio(s) por vencer o vencidos`}>
            <p>{dueOrOverdue.map((g) => `${g.name} (${g.paid_until ?? 'sin fecha'})`).join(' · ')}</p>
          </Alert>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Card className="min-w-0">
            <CardHeader className="flex-row items-center gap-2"><UserPlus className="h-5 w-5 text-emerald-600" /><CardTitle>Nuevo gim-admin</CardTitle></CardHeader>
            <CardContent className="pt-4">
              <form className="space-y-4" onSubmit={adminForm.handleSubmit((values) => createAdmin.mutate(values))} noValidate>
                <Field label="Email" htmlFor="admin-email" error={adminForm.formState.errors.email?.message} required>
                  <Input id="admin-email" type="email" autoComplete="off" {...adminForm.register('email', { required: 'Ingresá el email' })} />
                </Field>
                <Field label="Contraseña inicial" htmlFor="admin-password" error={adminForm.formState.errors.password?.message} hint="Mínimo 8 caracteres." required>
                  <Input id="admin-password" type="password" autoComplete="new-password" {...adminForm.register('password', { required: 'Elegí una contraseña', minLength: { value: 8, message: 'Mínimo 8 caracteres' } })} />
                </Field>
                <Field label="Gimnasio" htmlFor="admin-gym" error={adminForm.formState.errors.gymId?.message} required>
                  <Select id="admin-gym" {...adminForm.register('gymId', { required: 'Elegí un gimnasio' })}>
                    <option value="">Elegí un gimnasio</option>
                    {gyms.filter((g) => g.status !== 'suspended').map((gym) => <option key={gym.id} value={gym.id}>{gym.name} ({gym.slug})</option>)}
                  </Select>
                </Field>
                <Button type="submit" className="w-full" disabled={createAdmin.isPending || gyms.length === 0}><UserPlus className="h-4 w-4" />{createAdmin.isPending ? 'Creando…' : 'Crear admin'}</Button>
              </form>
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-6">
            <Card className="min-w-0">
              <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-emerald-600" /><CardTitle>Gimnasios</CardTitle></div>
                <Button size="sm" variant="outline" onClick={() => openGym()}><Plus className="h-4 w-4" /> Nuevo</Button>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input placeholder="Buscar por nombre, slug o contacto" value={gymSearch} onChange={(e) => setGymSearch(e.target.value)} />
                  <Select value={gymStatusFilter} onChange={(e) => setGymStatusFilter(e.target.value as 'all' | Gym['status'])}>
                    <option value="all">Todos los estados</option>
                    <option value="trial">trial</option>
                    <option value="active">active</option>
                    <option value="suspended">suspended</option>
                  </Select>
                  <Select value={gymPlanFilter} onChange={(e) => setGymPlanFilter(e.target.value as 'all' | Gym['plan'])}>
                    <option value="all">Todos los planes</option>
                    <option value="basic">basic</option>
                    <option value="premium">premium</option>
                  </Select>
                </div>
                {gymsQuery.isLoading ? <LoadingBlock label="Cargando gimnasios…" /> : gyms.length === 0 ? <p className="text-sm text-slate-500">No hay gimnasios cargados.</p> : filteredGyms.length === 0 ? <p className="text-sm text-slate-500">No hay gimnasios para ese filtro.</p> : (
                  <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto pr-1">
                    {filteredGyms.map((gym) => {
                      const billing = billingState(gym);
                      return (
                      <li key={gym.id} className="space-y-3 py-3">
                        <div className="flex flex-col gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">{gym.name}</p>
                            <p className="break-words text-xs text-slate-500">
                              {gym.slug} · {gym.plan} · socios activos {gym.active_members} · por vencer {gym.expiring_soon}
                            </p>
                            <p className="break-words text-xs text-slate-500">
                              Pago hasta: {gym.paid_until ?? '—'} · gracia {gym.grace_days}d · ${(gym.monthly_price_cents / 100).toFixed(2)}/mes
                            </p>
                            {(gym.contact_name || gym.contact_email || gym.contact_phone) && (
                              <p className="break-words text-xs text-slate-500">
                                Contacto: {[gym.contact_name, gym.contact_email, gym.contact_phone].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={billing.variant}>{billing.label}</Badge>
                            <Badge variant={gym.member_portal_enabled ? 'success' : 'neutral'}>{gym.member_portal_enabled ? 'Portal activo' : 'Portal cerrado'}</Badge>
                            <Badge variant={gym.status === 'suspended' ? 'danger' : gym.status === 'active' ? 'success' : 'warning'}>{gym.status}</Badge>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={() => openGym(gym)}><Pencil className="h-4 w-4" /> Editar</Button>
                          <Button size="sm" variant="outline" onClick={() => { setPaymentsGym(gym); setEditingPayment(null); setVoidingPayment(null); }}><Wallet className="h-4 w-4" /> Pagos</Button>
                          {gym.status === 'suspended' ? (
                            <Button size="sm" variant="outline" disabled={setGymStatus.isPending} onClick={() => setGymStatus.mutate({ id: gym.id, status: 'active' })}>Reactivar</Button>
                          ) : (
                            <Button size="sm" variant="ghost" disabled={setGymStatus.isPending} onClick={() => setGymStatus.mutate({ id: gym.id, status: 'suspended' })}>Suspender</Button>
                          )}
                          <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => setGymToDelete(gym)}>Eliminar</Button>
                        </div>
                      </li>
                    );})}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader><CardTitle>Administradores</CardTitle></CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input placeholder="Buscar por email o gimnasio" value={adminSearch} onChange={(e) => setAdminSearch(e.target.value)} />
                  <Select value={adminStatusFilter} onChange={(e) => setAdminStatusFilter(e.target.value as 'all' | Admin['status'])}>
                    <option value="all">Todos los estados</option>
                    <option value="active">active</option>
                    <option value="disabled">disabled</option>
                  </Select>
                  <Select value={adminGymFilter} onChange={(e) => setAdminGymFilter(e.target.value)}>
                    <option value="all">Todos los gimnasios</option>
                    {gyms.map((gym) => <option key={gym.id} value={String(gym.id)}>{gym.name}</option>)}
                  </Select>
                </div>
                {adminsQuery.isLoading ? <LoadingBlock label="Cargando administradores…" /> : admins.length === 0 ? <p className="text-sm text-slate-500">Todavía no hay gim-admins.</p> : filteredAdmins.length === 0 ? <p className="text-sm text-slate-500">No hay administradores para ese filtro.</p> : (
                  <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto pr-1">
                    {filteredAdmins.map((admin) => (
                      <li key={admin.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="break-all font-medium text-slate-800">{admin.email}</p>
                          <p className="break-words text-xs text-slate-500">{admin.gym_name ?? `Gimnasio ${admin.gym_id}`} · alta {formatDate(admin.created_at)}</p>
                          <p className="break-words text-xs text-slate-500">
                            {admin.last_login_at ? `Último acceso: ${formatDate(admin.last_login_at)}` : 'Sin accesos todavía'}
                            {admin.must_change_password ? ' · debe cambiar contraseña' : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge variant={admin.status === 'active' ? 'success' : 'warning'}>{admin.status}</Badge>
                          <Button size="sm" variant="outline" onClick={() => openAdmin(admin)}>Gestionar</Button>
                          <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => setAdminToDelete(admin)}>Eliminar</Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      <Modal
        open={creatingGym || Boolean(editingGym)}
        onClose={() => { setEditingGym(null); setCreatingGym(false); }}
        title={editingGym ? 'Editar gimnasio' : 'Nuevo gimnasio'}
        size="lg"
      >
        <form
          className="space-y-4"
          onSubmit={gymForm.handleSubmit((values) => saveGym.mutate({ values, gymId: editingGym?.id ?? null }))}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" htmlFor="gym-name" error={gymForm.formState.errors.name?.message} required><Input id="gym-name" {...gymForm.register('name', { required: 'Ingresá el nombre' })} /></Field>
            <Field label="Slug" htmlFor="gym-slug" error={gymForm.formState.errors.slug?.message} hint="Minúsculas, números y guiones." required><Input id="gym-slug" {...gymForm.register('slug', { required: 'Ingresá el slug' })} /></Field>
            <Field label="Plan" htmlFor="gym-plan" hint="Basic: sin rutinas automáticas ni portal. Premium: incluye ambos."><Select id="gym-plan" {...gymForm.register('plan')}><option value="basic">basic</option><option value="premium">premium</option></Select></Field>
            <Field label="Estado" htmlFor="gym-status"><Select id="gym-status" {...gymForm.register('status')}><option value="trial">trial</option><option value="active">active</option><option value="suspended">suspended</option></Select></Field>
            <Field label="Precio mensual (ARS)" htmlFor="gym-price"><Input id="gym-price" type="number" min={0} step="0.01" {...gymForm.register('monthlyPriceCents')} /></Field>
            <Field label="Días de gracia" htmlFor="gym-grace"><Input id="gym-grace" type="number" min={0} max={90} {...gymForm.register('graceDays')} /></Field>
            <Field label="Contacto" htmlFor="gym-contact-name"><Input id="gym-contact-name" {...gymForm.register('contactName')} /></Field>
            <Field label="Email contacto" htmlFor="gym-contact-email"><Input id="gym-contact-email" type="email" {...gymForm.register('contactEmail')} /></Field>
            <Field label="Teléfono contacto" htmlFor="gym-contact-phone"><Input id="gym-contact-phone" {...gymForm.register('contactPhone')} /></Field>
          </div>
          <Field label="Notas" htmlFor="gym-notes"><Input id="gym-notes" {...gymForm.register('notes')} /></Field>
          {!editingGym && (
            <div className="grid gap-4 rounded-xl border border-slate-100 p-3 sm:grid-cols-2">
              <p className="text-xs font-medium text-slate-600 sm:col-span-2">Admin inicial (opcional, se crea junto al gimnasio)</p>
              <Field label="Email admin" htmlFor="gym-admin-email"><Input id="gym-admin-email" type="email" autoComplete="off" {...gymForm.register('adminEmail')} /></Field>
              <Field label="Contraseña admin" htmlFor="gym-admin-pass" hint="Mínimo 8 caracteres."><Input id="gym-admin-pass" type="password" autoComplete="new-password" {...gymForm.register('adminPassword')} /></Field>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saveGym.isPending}>{saveGym.isPending ? 'Guardando…' : 'Guardar'}</Button>
            <Button type="button" variant="outline" onClick={() => { setEditingGym(null); setCreatingGym(false); }}>Cancelar</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(paymentsGym)} onClose={() => setPaymentsGym(null)} title={`Pagos · ${paymentsGym?.name ?? ''}`} size="lg">
        <div className="space-y-4">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={paymentForm.handleSubmit((values) => addPayment.mutate(values))}>
            <Field label="Período desde" htmlFor="pay-start" required><Input id="pay-start" type="date" {...paymentForm.register('periodStart', { required: true })} /></Field>
            <Field label="Período hasta" htmlFor="pay-end" required><Input id="pay-end" type="date" {...paymentForm.register('periodEnd', { required: true })} /></Field>
            <Field label="Monto (ARS)" htmlFor="pay-amount" required><Input id="pay-amount" type="number" min={0} step="0.01" {...paymentForm.register('amountCents', { required: true })} /></Field>
            <Field label="Método" htmlFor="pay-method"><Select id="pay-method" {...paymentForm.register('method')}><option value="transfer">transfer</option><option value="cash">cash</option><option value="card">card</option><option value="other">other</option></Select></Field>
            <Field label="Referencia" htmlFor="pay-ref"><Input id="pay-ref" {...paymentForm.register('reference')} /></Field>
            <Field label="Notas" htmlFor="pay-notes"><Input id="pay-notes" {...paymentForm.register('notes')} /></Field>
            <div className="sm:col-span-2"><Button type="submit" disabled={addPayment.isPending}>Registrar pago</Button></div>
          </form>
          {paymentsQuery.isLoading ? <LoadingBlock label="Cargando pagos…" /> : (paymentsQuery.data?.payments ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">Sin pagos registrados.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {(paymentsQuery.data?.payments ?? []).map((p) => (
                <li key={p.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">{p.period_start} a {p.period_end} · ${ (p.amount_cents / 100).toFixed(2) }</p>
                      <p className="text-slate-500">{p.method}{p.reference ? ` · ${p.reference}` : ''}{p.notes ? ` · ${p.notes}` : ''}</p>
                      {p.voided_at && <p className="text-rose-700">Anulado · {p.void_reason}</p>}
                    </div>
                    {!p.voided_at && (
                      <div className="flex shrink-0 gap-2">
                        <Button size="sm" variant="ghost" onClick={() => {
                          setEditingPayment(p);
                          paymentForm.reset({
                            periodStart: p.period_start, periodEnd: p.period_end,
                            amountCents: String(p.amount_cents / 100), method: p.method,
                            reference: p.reference, notes: p.notes,
                          });
                        }}>Editar</Button>
                        <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => { setVoidingPayment(p); setVoidReason(''); }}>Anular</Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <Modal open={Boolean(editingPayment)} onClose={() => setEditingPayment(null)} title={`Editar pago · ${editingPayment?.period_start ?? ''}`} size="lg">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={paymentForm.handleSubmit((values) => savePayment.mutate(values))}>
          <Field label="Período desde" htmlFor="edit-pay-start" required><Input id="edit-pay-start" type="date" {...paymentForm.register('periodStart', { required: true })} /></Field>
          <Field label="Período hasta" htmlFor="edit-pay-end" required><Input id="edit-pay-end" type="date" {...paymentForm.register('periodEnd', { required: true })} /></Field>
          <Field label="Monto (ARS)" htmlFor="edit-pay-amount" required><Input id="edit-pay-amount" type="number" min={0} step="0.01" {...paymentForm.register('amountCents', { required: true })} /></Field>
          <Field label="Método" htmlFor="edit-pay-method"><Select id="edit-pay-method" {...paymentForm.register('method')}><option value="transfer">transfer</option><option value="cash">cash</option><option value="card">card</option><option value="other">other</option></Select></Field>
          <Field label="Referencia" htmlFor="edit-pay-ref"><Input id="edit-pay-ref" {...paymentForm.register('reference')} /></Field>
          <Field label="Notas" htmlFor="edit-pay-notes"><Input id="edit-pay-notes" {...paymentForm.register('notes')} /></Field>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={savePayment.isPending}>{savePayment.isPending ? 'Guardando…' : 'Guardar'}</Button>
            <Button type="button" variant="outline" onClick={() => setEditingPayment(null)}>Cancelar</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(voidingPayment)} onClose={() => setVoidingPayment(null)} title="Anular pago" size="sm">
        <div className="space-y-4">
          <Alert variant="danger" title="Acción controlada">
            El pago de <strong>{voidingPayment?.period_start} a {voidingPayment?.period_end}</strong> quedará anulado y se recalculará `paid_until` con los pagos vigentes. La anulación queda en la auditoría.
          </Alert>
          <Field label="Motivo" htmlFor="void-reason" required><Input id="void-reason" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Ej. Pago duplicado" /></Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setVoidingPayment(null)}>Cancelar</Button>
            <Button variant="danger" disabled={cancelPayment.isPending || voidReason.trim().length < 3} onClick={() => voidingPayment && cancelPayment.mutate({ id: voidingPayment.id, reason: voidReason.trim() })}>
              {cancelPayment.isPending ? 'Anulando…' : 'Anular pago'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(adminAction)} onClose={() => setAdminAction(null)} title={`Admin · ${adminAction?.email ?? ''}`}>
        <form className="space-y-4" onSubmit={adminEditForm.handleSubmit((values) => saveAdmin.mutate(values))}>
          <Field label="Email" htmlFor="admin-edit-email">
            <Input id="admin-edit-email" type="email" autoComplete="off" {...adminEditForm.register('email', { required: 'Ingresá el email' })} />
          </Field>
          <Field label="Gimnasio" htmlFor="admin-edit-gym">
            <Select id="admin-edit-gym" {...adminEditForm.register('gymId')}>
              {gyms.filter((g) => g.status !== 'suspended' || g.id === adminAction?.gym_id).map((gym) => (
                <option key={gym.id} value={gym.id}>{gym.name} ({gym.slug})</option>
              ))}
            </Select>
          </Field>
          <Field label="Estado" htmlFor="admin-status"><Select id="admin-status" {...adminEditForm.register('status')}><option value="active">active</option><option value="disabled">disabled</option></Select></Field>
          <Field label="Nueva contraseña (opcional)" htmlFor="admin-new-password" hint="Si la cargás, se resetea y se cierran sesiones."><Input id="admin-new-password" type="password" autoComplete="new-password" {...adminEditForm.register('password')} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" {...adminEditForm.register('mustChangePassword')} /> Forzar cambio de contraseña</label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saveAdmin.isPending}>{saveAdmin.isPending ? 'Guardando…' : 'Guardar'}</Button>
            <Button type="button" variant="outline" onClick={() => setAdminAction(null)}>Cancelar</Button>
            {adminAction && (
              <Button type="button" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => setAdminToDelete(adminAction)}>
                Eliminar admin
              </Button>
            )}
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(adminToDelete)} onClose={() => setAdminToDelete(null)} title="Eliminar administrador" size="sm">
        <div className="space-y-4">
          <Alert variant="danger" title="Acción permanente">
            Se va a eliminar la cuenta de <strong>{adminToDelete?.email}</strong>. También se cerrarán sus sesiones.
          </Alert>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setAdminToDelete(null)}>Cancelar</Button>
            <Button
              variant="danger"
              disabled={deleteAdmin.isPending || !adminToDelete}
              onClick={() => adminToDelete && deleteAdmin.mutate(adminToDelete.id)}
            >
              {deleteAdmin.isPending ? 'Eliminando…' : 'Eliminar administrador'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(gymToDelete)} onClose={() => setGymToDelete(null)} title="Eliminar gimnasio" size="md">
        <div className="space-y-4">
          <Alert variant="danger" title="Acción permanente">
            Se va a eliminar <strong>{gymToDelete?.name}</strong> ({gymToDelete?.slug}) y sus datos asociados (admins/socios/planes/rutinas/pagos/etc.). Esta acción no se puede deshacer.
          </Alert>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setGymToDelete(null)}>Cancelar</Button>
            <Button
              variant="danger"
              disabled={deleteGym.isPending || !gymToDelete}
              onClick={() => gymToDelete && deleteGym.mutate(gymToDelete.id)}
            >
              {deleteGym.isPending ? 'Eliminando…' : 'Eliminar gimnasio'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
