# Fases de migración — estado y pendientes

**Propósito:** dejar constancia del avance real de la migración multi-usuario y de las fases que faltan, para que cualquier sesión nueva sepa qué está hecho, qué no y con qué criterios continuar.

**Última actualización:** 19 de diciembre de 2026.

> Este archivo manda sobre el estado de la migración. `docs/DOCUMENTACION_TECNICA.md` describe el diseño objetivo, pero algunas secciones quedaron desactualizadas (ver «Reglas de lectura»).

---

## Reglas de lectura

- El repositorio **ya usa PostgreSQL** (`pg`, SQL parametrizado). Las secciones de `DOCUMENTACION_TECNICA.md` que hablan de SQLite, Turso o `libsql` describen el MVP viejo: **no aplican**.
- **Decisión vigente:** se mantiene SQL crudo con `queryAll/queryOne/execute/transaction`. **No** se migra a Drizzle ORM salvo pedido explícito; no aporta valor al alcance actual y agranda el diff.
- La app ya es multi-gimnasio a nivel datos (`gyms`, `gym_id`) y multi-rol (`super_admin`, `admin`, `member`). El producto final original de la documentación era de un solo gimnasio; el alcance actual es multi-gimnasio con panel general.
- Antes de tocar código, leer `src/server/AGENTS.md` y `src/client/AGENTS.md`.
- No editar artefactos generados: `src/server/infra/db/migrations.generated.ts`, `public/`, `dist/`, `data/`, `package-lock.json`.

---

## Fase 1 — Auth multi-usuario y portal del socio (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- Usuarios y sesiones en PostgreSQL (`users`, `sessions`). Cookie `gym_session` con token opaco guardado hasheado (sha256), 12 h, revocable.
- Login por email + contraseña. Bloqueo persistido en `users.failed_attempts` / `locked_until`: 5 fallos, 15 minutos.
- Roles:
  - `super_admin` (Admin general): panel `/general`, lista gimnasios y crea gim-admins. No accede a datos de socios.
  - `admin` (Admin de gimnasio): panel completo de su gimnasio.
  - `member` (Socio): portal con sus rutinas y cuota.
- Registro público de socios «cuenta primero»: crea la cuenta sin gimnasio; después el socio elige un gimnasio con portal habilitado (`/portal/elegir-gimnasio`) e ingresa la contraseña única del gimnasio (`gyms.member_portal_password_hash`), configurable por el gim-admin en `/portal-socios`.
- Scope por gimnasio con `AsyncLocalStorage` (`runWithTenant`). Los repositorios siguen llamando a `getDefaultGymId()`, que ahora resuelve el gimnasio del actor autenticado.
- Seed idempotente: el dueño actual pasa a `admin` del gimnasio por defecto; `super_admin` opcional por entorno.
- API: `/api/auth/*`, `/api/me/*`, `/api/general/*`, `/api/gym/portal`.
- Tests de API: login por email, alta de socio, aislamiento por rol, creación de gim-admin y lockout persistido.
- Migración `supabase/migrations/20261207000000_member_portal_password.sql`.

### Variables nuevas

- `OWNER_EMAIL` (default `admin@gimnasio.local`).
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_PASSWORD_HASH` (opcionales).
- Se reutilizan `OWNER_PASSWORD` / `OWNER_PASSWORD_HASH`.

### Atajos conscientes / deuda de Fase 1

- El alta de socio apuntaba al gimnasio por defecto (`GYM_SLUG`). **Resuelto el 11/12/2026 (B1)** con `gymSlug` explícito y **actualizado el 19/12/2026** a registro «cuenta primero» sin slug: la cuenta se crea sin gimnasio y el socio elige uno desde `/portal/elegir-gimnasio` con la contraseña del portal. `PortalSettingsPage` muestra el enlace público `/register` y la contraseña del portal; `tests/api.test.ts` verifica el flujo y el aislamiento entre dos gimnasios.
- No hay reseteo de contraseña ni invitaciones.
- `audit_logs` existe en el esquema pero todavía no se escribe.
- El rate limit por IP usa un store compartido en PostgreSQL desde el 13/12/2026 (B4); antes era por instancia en serverless. El lockout por cuenta es persistente.
- No hay tabla de registros de entrenamiento; por eso el portal muestra rutina, cuota e historial de rutinas, no «entrenamientos de la semana/mes».
- `getDefaultGymId()` conserva el nombre viejo aunque ya respeta el tenant.

### Verificación usada

```bash
npm run typecheck
npm run build
# Los tests de API se saltean sin TEST_DATABASE_URL.
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
```

---

## Fase 2 — Ciclo de vida completo de la cuenta de socio (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- **Cuenta independiente del gimnasio (19/12/2026).** `POST /api/auth/register` crea la cuenta sin gimnasio y sin `gymSlug`; el perfil vive en `users` (`first_name`, `last_name`, `dni`, `phone`). El socio inicia sesión, edita su perfil y elige un gimnasio en `/portal/elegir-gimnasio` (`GET /api/me/gyms`, `POST /api/me/join-gym` con `{ gymId, portalPassword }`). El picker solo lista gimnasios con portal habilitado y acceso vigente. Al unirse se reactiva/vincula una ficha existente por email o DNI sin duplicarla, o se crea; fichas ambiguas o ya vinculadas a otra cuenta dan `CONFLICT`.
- **Baja y eliminación de cuenta (19/12/2026).** `POST /api/me/leave-gym` exige una cuota no anulada vigente (`starts_on <= hoy <= ends_on`) salvo que la ficha todavía no tenga rutinas ni cuotas registradas (baja libre ante una unión accidental); archiva la ficha del gimnasio y desvincula la cuenta sin revocar la sesión. `DELETE /api/me/account` exige contraseña actual y no pertenecer a un gimnasio; borra `users` (sesiones/dispositivos/tokens en cascada) y conserva las fichas archivadas y todo el historial. Audita `member.joined_gym`, `member.left_gym` y `account.deleted` sin contraseñas ni datos de salud.
- **Migración** `supabase/migrations/20261219000000_member_account_independent.sql`.
- **Vinculación al unirse a un gimnasio.** Se busca un socio del gimnasio destino por email o DNI. Si existe uno sin cuenta, se asocia el `user` y se reactiva sin duplicar `members`; si ya tiene cuenta o los datos coinciden con más de un socio, responde `CONFLICT` con mensaje claro.
- **Reseteo de contraseña.**
  - Tabla `password_reset_tokens` (`user_id`, `token_hash` sha256, `expires_at` 1 h, `used_at`).
  - Endpoints `POST /api/auth/password-reset` (respuesta genérica, sin revelar si el email existe) y `POST /api/auth/password-reset/confirm` (token de un solo uso).
  - Envío con **Brevo por API HTTP** (`BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`). Sin proveedor configurado, el evento se loguea sin token y el flujo responde igual.
  - **Envío real verificado (11/12/2026), sin dominio propio:** Brevo entregó el smoke test y un enlace de reseteo usando su dominio compartido (`*.brevosend.com`); el correo de prueba se abrió y el enlace se usó. El webhook de rebotes está desplegado y probado (401 sin token, 200 con token, rebote auditado).
  - El reseteo revoca todas las sesiones del usuario.
- **Cambio de contraseña propio.** `POST /api/auth/password` con contraseña actual; revoca sesiones y limpia la cookie.
- **Gestión de cuentas del gimnasio.** `GET /api/gym/users` y `PATCH /api/gym/users/:id` para deshabilitar/reactivar y forzar `must_change_password`. Deshabilitar y forzar el cambio revocan las sesiones abiertas; `requirePasswordChanged` bloquea el resto del panel hasta cambiarla.
- **UI.** Páginas de «olvidé mi contraseña», «nueva contraseña», «cambiar contraseña» y «Cuentas de socios» en `/cuentas`; enlace desde el login y aviso de cambio obligatorio.
- **Auditoría.** `audit_logs` registra `admin.created`, `portal.updated`, `user.disabled`, `user.reactivated`, `user.force_password_change`, `user.force_password_change_cleared`, `password.reset_requested` y `password.reset_completed`. Solo IDs y metadatos mínimos; nunca contraseñas, tokens ni datos de salud.
- **Migración** `supabase/migrations/20261207010000_account_lifecycle.sql` (con RLS y revoke para `anon`/`authenticated`).
- **Tests de API:** vinculación sin duplicado, conflicto de alta repetida, deshabilitación con corte de sesión, token válido/vencido/usado, reseteo con revocación de sesiones, cambio forzado y auditoría.

### Variables nuevas

- `BREVO_API_KEY` (obligatoria en producción).
- `EMAIL_FROM` (obligatoria en producción; email verificado en Brevo).
- `EMAIL_FROM_NAME` (opcional; default `GYM_NAME`).
- `BREVO_WEBHOOK_TOKEN` (obligatoria en producción; protege el webhook de rebotes).

### Atajos conscientes / deuda de Fase 2

- No hay flujo de invitación separado: crear cuenta es registro público «cuenta primero» y la unión al gimnasio usa la contraseña de su portal. El reseteo cubre la recuperación.
- **Falta autenticar un dominio propio en Brevo.** Hoy el envío funciona con el dominio compartido de Brevo; el dominio propio es una mejora de entregabilidad/reputación, no un bloqueante funcional.
- El gim-admin no puede resetear la contraseña de un socio desde el panel; el socio usa «olvidé mi contraseña». En producción el proveedor de email es obligatorio, así que el enlace siempre puede salir.
- El reseteo responde igual exista o no la cuenta, pero el tiempo de respuesta puede variar. Suficiente para el alcance actual.
- Los rebotes de Brevo (`hard_bounce`, `invalid_email`, `blocked`, `spam`, `error`) se registran en `audit_logs` con `email.delivery_failed`; visibles en el panel de auditoría de plataforma (`/general/auditoria`, I16).
- Los tokens vencidos no se purgan aún; Fase 7 incluye limpieza periódica.
- No se puede cambiar el email de la cuenta desde el portal.
- Rate limit por IP con store compartido en PostgreSQL desde el 13/12/2026 (B4).

### Verificación usada

```bash
npm run typecheck
npm test
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
npm run build
```

Verificación 19/12/2026 contra PostgreSQL de prueba: **94/94 tests OK** (62 de API), incluidos picker de gimnasios, unión/vinculación por email o DNI, conflictos, baja con cuota vigente, cambio de gimnasio, eliminación de cuenta con borrado en cascada y auditoría. `npm run typecheck` y `npm run build` OK.

---

## Fase 3 — Registro de entrenamiento semanal/mensual (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- **Tabla `workout_logs`** (`supabase/migrations/20261207020000_workout_logs.sql`):
  - `id`, `gym_id`, `member_id`, `routine_id`, `routine_version`, `performed_on` (date), `day_index`, `completed`, `duration_minutes` (0–600), `notes`, `created_at`.
  - Índice `(gym_id, member_id, performed_on desc)`.
  - `UNIQUE(member_id, routine_id, routine_version, performed_on, day_index)` para idempotencia.
  - FK compuesta `(gym_id, member_id)` a `members`, RLS y revoke para `anon`/`authenticated`.
- **API del socio** (módulo `me`):
  - `POST /api/me/training`: marca una sesión. `performedOn` es opcional y usa `today()` (TZ de negocio). `routineId` se valida contra el socio del actor; `dayIndex` debe existir en la rutina.
  - `GET /api/me/training?from=...&to=...`: rango ISO; por defecto mes actual hasta hoy; máximo 366 días. Solo devuelve registros del socio autenticado.
  - `DELETE /api/me/training/:id`: deshace el registro; 404 si no es del socio.
- **UI del portal**: página `/portal/entrenamiento` con navegación de semanas, fecha seleccionable, adherencia semanal y mensual, detalle de la semana y marcado/desmarcado por día de rutina. Enlace desde el portal y el menú del socio.
- **Contratos**: `WorkoutLog` en `src/shared/types.ts`; `trainingLogSchema` y `trainingQuerySchema` en `src/shared/schemas.ts`.
- **Tests de API:** registro y listado, idempotencia, `dayIndex` inválido, rango invertido, aislamiento entre socios, borrado propio y borrado cruzado rechazado.

### Reglas respetadas

- El `memberId` sale del actor, nunca del body.
- No se puede leer ni escribir contra rutinas o registros de otro socio.
- Fechas de negocio con `today()` / `APP_TZ`.
- Sin datos de salud ni notas íntimas en respuestas de administración (el admin no consume estos endpoints).

### Atajos conscientes / deuda de Fase 3

- `completed` siempre se guarda en `true`: deshacer borra la fila en vez de marcar `false`.
- No se registran series, repeticiones ni peso por ejercicio: alcanza con la sesión hecha.
- No hay vista de adherencia en el panel admin (era opcional en el alcance).
- La adherencia mensual se estima con `daysPerWeek × semanas del mes`, no con un calendario de sesiones planificadas.
- No se purgan registros viejos.

### Verificación usada

```bash
npm run typecheck
npm test
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
npm run build
```

---

## Fase 4 — Eventos e inscripciones (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- **Tablas `events` y `event_inscriptions`** (`supabase/migrations/20261208000000_events.sql`):
  - `events`: título, descripción, `event_at`, `registration_closes_at` (evento − 1 h), `cancellation_deadline` (evento − 2 h), estado, cupo y `created_by`.
  - `event_inscriptions`: snapshot de nombre/apellido/email/teléfono, `cancelled_at`, FK compuesta a `members` y `UNIQUE(event_id, member_id)`.
  - RLS y revoke para `anon`/`authenticated`.
- **Máquina de estados** en `src/server/modules/events/service.ts`: `draft → published → closed → archived`, más `published → archived` y `draft → archived`. Las transiciones inválidas responden `CONFLICT`.
- **API admin** (`/api/gym/events`): listar, crear (siempre en borrador), editar mientras no esté cerrado/archivado, cambiar estado y listar inscriptos (incluye cancelados).
- **API socio** (`/api/me/events`): ver eventos publicados, inscribirse y cancelar. El `memberId` sale del actor; un socio solo ve sus propios datos y su inscripción.
- **Reglas heredadas de `form-refaccionado`:** nombre/apellido ≥ 3, email válido, teléfono `^[\d\s+-]{8,20}$`, inscripción hasta 1 h antes y cancelación hasta 2 h antes.
- **Cupo:** validado dentro de la transacción con lock de la fila del evento y conteo de inscripciones activas.
- **Reinscripción:** cancelar conserva la fila; volver a inscribirse actualiza el snapshot y limpia `cancelled_at`.
- **Auditoría:** `event.inscription_created` y `event.inscription_cancelled`.
- **UI:** página admin `/eventos` (alta/edición, publicación/cierre/archivo e inscriptos) y página socio `/portal/eventos` (inscripción con datos precargados y cancelación).
- **Tests de API:** snapshot e idempotencia, estados inválidos, ventanas de inscripción/cancelación, cupo, aislamiento entre socios y auditoría.

### Atajos conscientes / deuda de Fase 4

- No hay notificaciones por email de inscripción ni cancelación.
- Los estados no cambian solos: publicar/cerrar/archivar es manual. Las fechas bloquean inscripciones aunque el estado siga en `published`.
- El listado del admin incluye inscripciones canceladas; el conteo y el cupo usan solo las activas.
- No hay ubicación, imágenes ni preguntas personalizadas por evento.
- Sin paginación: alcanza para el volumen actual de eventos e inscriptos.
- El socio no puede editar una inscripción activa; debe cancelar y volver a inscribirse dentro de la ventana.

### Verificación usada

```bash
npm run typecheck
npm test
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
npm run build
```

---

## Fase 5 — Panel general (plataforma) (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- **Gimnasios (super_admin):** crear, editar, suspender/reactivar.
  - `POST /api/general/gyms`, `PATCH /api/general/gyms/:id`, `PATCH /api/general/gyms/:id/status`.
  - Al crear se siembran planes por defecto (3/4/5 días) para que el gym quede operable.
  - Suspender revoca sesiones de usuarios del gym y bloquea login (ya lo hacía `requireAuth`).
- **Admins de gimnasio:** alta, deshabilitar/reactivar, forzar cambio de contraseña y reset de contraseña.
  - `PATCH /api/general/admins/:id` (status / mustChangePassword / password). Reseteo y deshabilitación/forzado revocan sesiones.
- **Pagos de suscripción:** listar y registrar (`subscription_payments`).
  - `GET/POST /api/general/gyms/:id/payments`. Sin datos de socios.
- **Métricas agregadas por gimnasio:** socios activos y cuotas por vencer (7 días), calculadas en SQL.
- **Auditoría:** `gym.created/updated/suspended/reactivated`, `admin.created/disabled/reactivated/force_password_change(_cleared)/password_reset`, `subscription_payment.created`.
- **UI:** `/general` con ABM de gimnasios, pagos y gestión de admins.

### Atajos conscientes / deuda de Fase 5

- No se editan/eliminan pagos (historial).
- No hay paginación ni filtros en gimnasios/admins/pagos (volumen chico).
- Métricas: solo activos y por vencer; no incluye morosidad detallada.
- No se puede borrar gimnasio (solo suspender).
- `monthlyPriceCents`/`paid_until` se cargan manualmente; no hay conciliación automática.

### Verificación usada

```bash
npm run typecheck
npm test
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
npm run build
```

---

## Fase 5bis — Verificación por email en navegador nuevo (HECHA)

Estado: implementada en el árbol de trabajo, **sin commit al cierre de esta sesión**.

### Entregado

- `admin` y `super_admin` verifican por email al iniciar sesión desde un navegador/dispositivo sin cookie `gym_device`; `member` no verifica.
- La confianza queda en el **navegador que pidió el login**: `POST /login` deja `gym_login_pending`, el correo confirma el challenge y `GET /login/pending` entrega `gym_session` + `gym_device` en ese navegador, aunque el link se abra en otro (Gmail, otro dispositivo).
- Challenge de un solo uso, 15 min; `gym_device` por 365 días, httpOnly/sameSite lax/secure. `logout` conserva `gym_device`, así que el día siguiente se entra con contraseña sin correo.
- El link del correo se construye con el host real de la request (`APP_URL` solo como fallback), para no depender de un alias distinto de Vercel.
- Se revocan dispositivos con reset de contraseña y al suspender gimnasios. Fallo de Brevo: no bloquea el login y se audita.
- Migración `supabase/migrations/20261216020000_admin_device_verification.sql` (`login_challenges`, `trusted_devices`).
- Implementación y detalle del flujo: `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md` § 5.1.1. Tests en `tests/api.test.ts` (corren con `TEST_DATABASE_URL`).

### Atajos conscientes / deuda de Fase 5bis

- Si se cierra la ventana que pidió el login antes de confirmar, hay que repetir el login y usar el correo más reciente.
- No hay UI para revocar dispositivos uno por uno: solo reset de contraseña o suspensión.

### Verificación usada

```bash
npm run typecheck
TEST_DATABASE_URL='postgres://.../gimnasio_test' npm test
npm run build
```

---

## Fase 6 — Producción en VPS y operación

**Objetivo:** salir de Vercel/Supabase si se confirma ese destino.

**Estado actual (12/12/2026):** los scripts de backup y restore drill están implementados y probados localmente, pero **la operación en VPS todavía no está montada**. Falta cargar la clave de cifrado, activar el backup diario, copiar los backups fuera del servidor y desplegar NGINX/PostgreSQL en el VPS. El detalle está en B3 de `docs/PENDIENTES_LANZAMIENTO_MVP.md`.

### Alcance

- PostgreSQL local en el VPS con rol de app con grants limitados (nunca superuser).
- NGINX + TLS (Certbot), `proxy_pass /api`, estáticos del build del cliente.
- Ajustar `trust proxy` al chain real (Cloudflare + NGINX).
- Backups: `pg_dump` diario → gzip → cifrado (`age`/`gpg`) → Storage Box; retención 30 diarios + 12 mensuales; restore drill trimestral.
- Monitoreo de `/api/health`, logs y alerta de backup fallido.
- Eliminar `vercel.json` y `src/vercel.ts` **solo** cuando el corte esté confirmado.

### Criterio de terminado

- Deploy reproducible con runbook de restore probado.
- Secretos rotados y documentados.
- Smoke tests post-deploy y paridad de conteos.

---

## Fase 7 — Endurecimiento y deuda técnica

Ítems chicos que no bloquean producto pero conviene cerrar:

- Rate limit por IP con store compartido: implementado en PostgreSQL el 13/12/2026 (B4).
- Limpieza periódica de sesiones expiradas y tokens usados.
- CI con servicio PostgreSQL para correr los tests de API: workflow creado y **CI en verde confirmado (15/12/2026)**.
- Revisar CSP/headers y CORS implícito al cambiar de dominio.
- Exportación de datos del gimnasio (socios, cuotas, rutinas) para portabilidad.
- Renombrar `getDefaultGymId()` a algo como `getRequestGymId()` cuando se toque ese archivo.
- Evaluar Drizzle **solo** si aparece una necesidad concreta; la decisión actual es no migrar.

---

## Orden recomendado

```
Fase 1 (hecha) → Fase 2 (hecha) → Fase 3 (hecha) → Fase 4 (hecha) → Fase 5 (hecha) → Fase 5bis (hecha) → Fase 6
                                                   ↘ Fase 7 (continuo, sin bloquear)
```

Dependencias:

- Fase 2 antes de Fase 3: sin cuentas recuperables, el registro de entrenamiento queda frágil.
- Fase 4 puede ir en paralelo con Fase 3 si hay dos personas.
- Fase 6 depende de que el alcance de eventos/portal esté cerrado para no migrar dos veces.

---

## Archivos clave de la Fase 1

- `src/server/modules/auth/` — repositorio, servicio, controlador, rutas y middlewares.
- `src/server/infra/db/tenant.ts` — scope por gimnasio con `AsyncLocalStorage`.
- `src/server/infra/db/seed.ts` — bootstrap idempotente de admin y super_admin.
- `src/server/app.ts` — orden de guards por rol.
- `src/server/modules/me/` — API del portal del socio.
- `src/server/modules/general/` — API del panel general.
- `src/server/modules/gym/` — contraseña del portal de socios.
- `src/shared/types.ts`, `src/shared/schemas.ts` — contratos de auth.
- `src/client/lib/auth.tsx`, `src/client/App.tsx` — sesión y rutas por rol.
- `src/client/pages/RegisterPage.tsx`, `MemberPortalPage.tsx`, `MemberRoutinePage.tsx`, `GeneralPage.tsx`, `PortalSettingsPage.tsx`.
- `tests/api.test.ts` — cobertura de roles, alta y lockout.
- `supabase/migrations/20261207000000_member_portal_password.sql`.

---

## Checklist al cerrar cualquier fase

```bash
npm run typecheck
npm test                                  # unitarios
TEST_DATABASE_URL='postgres://...' npm test  # API contra PostgreSQL de prueba
npm run build
# Si hubo SQL:
npm run migrations:generate
git status --short                        # confirmar migración generada
```

Recordar: no loguear datos de salud, contraseñas ni tokens; SQL siempre parametrizado; entrada validada con Zod.
