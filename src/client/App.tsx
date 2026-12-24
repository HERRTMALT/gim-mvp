import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import type { Role } from '../shared/types';
import { AuthProvider, homePathForRole, useAuth } from './lib/auth';
import { PreferencesProvider } from './lib/preferences';
import { AppLayout } from './components/AppLayout';
import { MemberLayout } from './components/MemberLayout';
import { Alert, Button, Card, SplashScreen } from './components/ui';
import { AccountsPage } from './pages/AccountsPage';
import { AuditPage } from './pages/AuditPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { DataPage } from './pages/DataPage';
import { EventsPage } from './pages/EventsPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { GeneralPage } from './pages/GeneralPage';
import { GeneralLayout } from './components/GeneralLayout';
import { LegalDocumentPage, LegalIndexPage } from './pages/LegalPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { MemberDetailPage } from './pages/MemberDetailPage';
import { MemberEventsPage } from './pages/MemberEventsPage';
import { MemberFormPage } from './pages/MemberFormPage';
import { MemberGymPickerPage } from './pages/MemberGymPickerPage';
import { MemberPortalPage } from './pages/MemberPortalPage';
import { MemberRoutinePage } from './pages/MemberRoutinePage';
import { MemberTrainingPage } from './pages/MemberTrainingPage';
import { MembersPage } from './pages/MembersPage';
import { PlansPage } from './pages/PlansPage';
import { QuickDayPassPage } from './pages/QuickDayPassPage';
import { ManualRoutinePage } from './pages/ManualRoutinePage';
import { PortalSettingsPage } from './pages/PortalSettingsPage';
import { RegisterPage } from './pages/RegisterPage';
import { RoutineEditorPage } from './pages/RoutineEditorPage';
import { RoutineViewPage } from './pages/RoutineViewPage';
import { RoutineWizardPage } from './pages/RoutineWizardPage';
import { SettingsPage } from './pages/SettingsPage';
import { VerifyLoginPage } from './pages/VerifyLoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoutes() {
  const { status, authError, retryAuth } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <SplashScreen />;
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <Card className="w-full max-w-md space-y-4 p-6">
          <Alert variant="danger" title="No pudimos comprobar tu sesión">
            {authError ?? 'Revisá tu conexión e intentá de nuevo.'}
          </Alert>
          <div className="flex gap-2">
            <Button onClick={() => void retryAuth()}>Reintentar</Button>
            <Button variant="outline" onClick={() => window.location.reload()}>Recargar</Button>
          </div>
        </Card>
      </div>
    );
  }

  return <Outlet />;
}

// Si el admin forzó un cambio de contraseña, no se puede usar el resto del panel.
function PasswordChangeGate() {
  const { user } = useAuth();
  const location = useLocation();

  if (user?.mustChangePassword && location.pathname !== '/cambiar-contrasena') {
    return <Navigate to="/cambiar-contrasena" replace />;
  }

  return <Outlet />;
}

// Solo deja pasar a los roles indicados; si no, manda a su panel.
function RoleRoute({ allow }: { allow: Role[] }) {
  const { user } = useAuth();

  if (!user) return <Navigate to="/login" replace />;
  if (!allow.includes(user.role)) return <Navigate to={homePathForRole(user.role, user.gymId)} replace />;

  return <Outlet />;
}

// Un socio sin gimnasio elige uno antes de ver rutinas, eventos o entrenamiento.
function MemberGymGate() {
  const { user } = useAuth();

  if (user?.role === 'member' && user.gymId === null) {
    return <Navigate to="/portal/elegir-gimnasio" replace />;
  }

  return <Outlet />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <BrowserRouter>
          <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verificar-ingreso" element={<VerifyLoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/recuperar-contrasena" element={<ForgotPasswordPage />} />
            <Route path="/restablecer-contrasena" element={<ResetPasswordPage />} />
            <Route path="/legal" element={<LegalIndexPage />} />
            <Route path="/legal/:audience/:doc" element={<LegalDocumentPage />} />
            <Route element={<ProtectedRoutes />}>
              <Route path="cambiar-contrasena" element={<ChangePasswordPage />} />

              <Route element={<PasswordChangeGate />}>
                {/* Admin y dueño del gimnasio */}
                <Route element={<RoleRoute allow={['admin']} />}>
                  <Route element={<AppLayout />}>
                    <Route index element={<DashboardPage />} />
                    <Route path="socios" element={<MembersPage />} />
                    <Route path="socios/nuevo" element={<MemberFormPage />} />
                    <Route path="socios/pase-dia" element={<QuickDayPassPage />} />
                    <Route path="socios/:id" element={<MemberDetailPage />} />
                    <Route path="socios/:id/editar" element={<MemberFormPage />} />
                    <Route path="socios/:id/rutina/nueva" element={<RoutineWizardPage />} />
                    <Route path="socios/:id/rutina/manual" element={<ManualRoutinePage />} />
                    <Route path="rutinas/:id" element={<RoutineViewPage />} />
                    <Route path="rutinas/:id/editar" element={<RoutineEditorPage />} />
                    <Route path="planes" element={<PlansPage />} />
                    <Route path="eventos" element={<EventsPage />} />
                    <Route path="datos" element={<DataPage />} />
                    <Route path="cuentas" element={<AccountsPage />} />
                    <Route path="portal-socios" element={<PortalSettingsPage />} />
                    <Route path="ajustes" element={<SettingsPage />} />
                  </Route>
                </Route>

                {/* Socio */}
                <Route element={<RoleRoute allow={['member']} />}>
                  <Route element={<MemberLayout />}>
                    <Route path="portal/elegir-gimnasio" element={<MemberGymPickerPage />} />
                    <Route path="portal/ajustes" element={<SettingsPage />} />
                    <Route element={<MemberGymGate />}>
                      <Route path="portal" element={<MemberPortalPage />} />
                      <Route path="portal/entrenamiento" element={<MemberTrainingPage />} />
                      <Route path="portal/eventos" element={<MemberEventsPage />} />
                      <Route path="portal/rutinas/:id" element={<MemberRoutinePage />} />
                    </Route>
                  </Route>
                </Route>

                {/* Admin general */}
                <Route element={<RoleRoute allow={['super_admin']} />}>
                  <Route element={<GeneralLayout />}>
                    <Route path="general" element={<GeneralPage />} />
                    <Route path="general/auditoria" element={<AuditPage />} />
                    <Route path="general/ajustes" element={<SettingsPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
          <Toaster
            position="top-right"
            richColors
            closeButton
            toastOptions={{ duration: 4000 }}
          />
          <PwaUpdatePrompt />
          </AuthProvider>
        </BrowserRouter>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
