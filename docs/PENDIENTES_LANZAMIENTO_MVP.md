# Pendientes de lanzamiento — MVP

**Propósito:** listar lo que falta implementar antes de ofrecer el panel a gimnasios reales, con criterio de terminado por ítem, para que cualquier sesión nueva sepa qué atacar y cómo verificarlo.

**Última actualización:** 25 de diciembre de 2026 (verificación automática de fase 5 PWA; faltan pruebas manuales en dispositivos).

> Este archivo cubre **implementación faltante de producto**, no el estado de la migración. El estado por fases y la deuda ya asumida están en `docs/MIGRACION_FASES.md`; la operación y el despliegue, en `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`. Si un ítem choca con una decisión ya tomada, manda `MIGRACION_FASES.md`.

---

## Criterio de «listo para ofrecer»

Se puede vender cuando:

- Un gimnasio nuevo se da de alta y opera sin que un humano toque la base.
- Ningún dato se pierde: hay backup, restore probado y forma de corregir una carga errónea.
- Un socio puede recuperar su cuenta sin depender de que el dueño le pase una contraseña a mano.
- Los datos de salud tienen retención, exportación y borrado definidos.
- Los tests de API corren en CI contra PostgreSQL, no se saltean.

Todo lo que sigue es necesario; el orden está al final.

---

## Bloqueantes

### B1 — Alta de socio y elección de gimnasio (HECHO)

- **Problema:** el registro público dependía de un `gymSlug` y ataba la cuenta a un solo gimnasio.
- **Dónde:** `src/shared/schemas.ts`, `src/server/modules/auth/`, `src/server/modules/me/`, `src/server/modules/gym/`, `src/client/pages/RegisterPage.tsx`, `src/client/pages/MemberGymPickerPage.tsx`, `src/client/pages/SettingsPage.tsx`, `src/client/pages/PortalSettingsPage.tsx`.
- **Solución (19/12/2026):** registro público «cuenta primero» sin `gymSlug` ni contraseña de portal; después el socio elige un gimnasio con portal activo (`/portal/elegir-gimnasio`) e ingresa solo la contraseña de su portal. Al unirse se busca una ficha existente por email o DNI y se reactiva/vincula sin duplicar (o se crea si no existe); si hay datos ambiguos o la ficha ya tiene cuenta responde `CONFLICT`. La baja exige una cuota no anulada vigente (`starts_on <= hoy <= ends_on`), archiva la ficha y desvincula la cuenta sin revocar la sesión; la eliminación de cuenta exige contraseña actual y no tener gimnasio, y borra el usuario/sesiones mientras conserva la ficha archivada y su historial.
- **Terminado cuando:**
  - [x] El alta no usa el gimnasio por defecto ni exige slug/contraseña de gimnasio; la cuenta puede existir sin gimnasio y editar su perfil. Verificado en `tests/api.test.ts`.
  - [x] El picker lista solo gimnasios con portal habilitado y acceso vigente (excluye suspendidos y licencia vencida). `join-gym` valida la contraseña del portal elegido.
  - [x] La unión vincula/reactiva una ficha existente por email o DNI sin duplicar `members`; rechaza fichas ambiguas o con cuenta existente.
  - [x] La baja exige cuota vigente no anulada, archiva `members`, desvincula `users` y mantiene la sesión; el flujo permite luego unirse a otro gimnasio o eliminar la cuenta.
  - [x] Eliminar cuenta exige contraseña y ausencia de gimnasio; borra `users` (y en cascada sesiones/dispositivos/tokens) conservando ficha archivada e historial.
  - [x] Auditoría `member.joined_gym`, `member.left_gym` y `account.deleted` sin contraseñas ni datos de salud.
  - [x] Test de integración: aislamiento entre dos gimnasios, reagrupación por email/DNI, bloqueos y eliminación (`cuenta de socio independiente: elegir, cambiar de gimnasio y eliminar` en `tests/api.test.ts`).
- **Verificación 19/12/2026:** `npm run test:api` contra PostgreSQL de prueba: **94/94 tests OK** (62 de API). `npm run typecheck` y `npm run build` OK. Migración `supabase/migrations/20261219000000_member_account_independent.sql` embebida con `npm run migrations:generate`. No cubre el alta de un gimnasio nuevo: eso sigue siendo manual (B7).

### B2 — Recuperación de contraseña con Brevo (FUNCIONAL; FALTA DOMINIO PROPIO)

- **Problema:** el envío usa `BREVO_API_KEY` (`src/server/infra/email.ts`); sin proveedor configurado, el enlace no llega y no hay fallback visible.
- **Por qué importa:** sin recuperación real, cada olvido termina en soporte manual.
- **Dónde:** `src/server/infra/email.ts`, `src/server/config/env.ts`, `src/server/modules/auth/`, `src/server/modules/webhooks/`.
- **Terminado cuando:**
  - [x] Variables de email obligatorias en producción (falla al arrancar si faltan, no en silencio). Hecho el 11/12/2026 en `env.ts`.
  - [x] Envío real verificado **sin dominio propio**. Los logs de Brevo del 11/12/2026 muestran el smoke test entregado y abierto, y un enlace de reseteo entregado y usado. Brevo envía con su dominio compartido (`*.brevosend.com`), así que el flujo funciona aunque todavía no haya un dominio autenticado.
  - [x] Test de humo con proveedor real ejecutado (`npm run email:test -- destino@ejemplo.com`): el correo «Prueba de email — Gimnasio» figura como entregado/abierto en Brevo.
  - [x] Webhook `POST /api/webhooks/brevo` implementado y probado: 401 sin token, 200 con token y rebote auditado sin exponer el email (`tests/api.test.ts`). Está desplegado en producción; falta confirmar en el panel de Brevo que la URL esté cargada.
- **Único pendiente para cerrar B2:** autenticar un dominio propio (SPF/DKIM/DMARC), cambiar el remitente a ese dominio y cargar la URL del webhook en Brevo. **No bloquea el uso actual**: sin dominio propio la recuperación funciona; el dominio mejora entregabilidad, reputación y branding.

### B3 — Backups y restore (IMPLEMENTADO Y PROBADO; FALTA OPERARLO EN VPS)

- **Problema:** Fase 6 describe `pg_dump` diario cifrado y restore drill, pero no hay evidencia de que corra ni de que se haya restaurado nunca.
- **Por qué bloquea:** un gimnasio no confía sus datos sin backup probado.
- **Dónde:** `src/server/infra/backup.ts`, `scripts/backup-db.ts`, `scripts/restore-drill.ts`, `scripts/install-backup-timer.sh`, `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`.
- **Terminado cuando:**
  - [x] Backup cifrado con retención (30 diarios + 12 mensuales) implementado y probado. El 12/12/2026 `npm run db:backup` generó un dump cifrado real contra PostgreSQL local y aplicó la retención sin errores.
  - [ ] Backup diario automático activo en el host/VPS. Falta cargar `BACKUP_ENCRYPTION_KEY` (>= 16 caracteres) en el `.env` del servidor y activar el timer (`scripts/install-backup-timer.sh`) o un cron diario.
  - [x] Alerta si el backup falla (`notifyBackupFailure` vía Brevo / `BACKUP_ALERT_WEBHOOK_URL` en `src/server/infra/backup.ts`).
  - [x] Restore drill hecho y repetido, con conteos comparados y fecha registrada acá. Realizado el 11/12/2026 y repetido el 12/12/2026 con `npm run db:restore-drill` contra Postgres local: **11 tablas críticas comparadas, 0 diferencias**.
- **Pendiente para producción comercial en VPS:**
  - [ ] Copiar los backups fuera del VPS (Storage Box/S3) para sobrevivir a la pérdida del servidor. Hoy quedan solo en `data/backups/`.
  - [ ] Configurar `BACKUP_ALERT_EMAIL` o `BACKUP_ALERT_WEBHOOK_URL` y probar una alerta real.
- **Estado:** el mecanismo está funcional y probado; para vender con VPS falta la parte operativa (automatización + copia externa), no el código.

### B4 — Rate limit en memoria (HECHO)

- **Problema:** `LoginThrottle` guarda intentos en un `Map` (`src/server/modules/auth/throttle.ts`) y el limiter de Express también es por proceso. En serverless cada instancia tiene su propio estado.
- **Por qué bloquea:** fuerza bruta distribuida queda abierta; el lockout por cuenta sí persiste, pero el de IP no.
- **Dónde:** `src/server/modules/auth/routes.ts`, `src/server/modules/auth/throttle.ts`, store compartido (PostgreSQL o Redis).
- **Terminado cuando:**
  - [x] Rate limit por IP con store compartido. `PostgresRateLimitStore` (`src/server/infra/rate-limit-store.ts`) guarda los contadores en la tabla `rate_limit_counters`; login, alta y recuperación de contraseña lo usan. Hecho el 13/12/2026.
  - [x] Test: dos instancias simuladas comparten el contador (`tests/api.test.ts`, «rate limit compartido»). `npm run test:api`: 63/63 OK.
- **Nota:** `LoginThrottle` quedó sin uso; el bloqueo por cuenta es el de `users.failed_attempts`/`locked_until` y ya persiste en PostgreSQL.

### B5 — CI sin PostgreSQL (HECHO)

- **Problema:** `tests/api.test.ts` se saltea completo sin `TEST_DATABASE_URL` (`describeApi = hasTestDatabase ? describe : describe.skip`). Ya existe `npm run test:api` contra un PostgreSQL local (`scripts` + `.env.test.local`), pero no hay CI: sin `.github/workflows`, los 35 tests de API solo corren si alguien los lanza a mano.
- **Por qué bloquea:** los endpoints críticos (auth, roles, alta, lockout) no se prueban en cada cambio.
- **Dónde:** CI (`.github/workflows/ci.yml`), `package.json` (`test:api`), `tests/setup.ts`, `tests/api.test.ts`.
- **Estado:** workflow creado el 12/12/2026 y CI corriendo en verde en GitHub (confirmado por el usuario el 15/12/2026). El job levanta PostgreSQL 17 como servicio, exporta `TEST_DATABASE_URL`, corre `typecheck`, `npm test` (sin saltear API), verifica que el archivo de migraciones generado no cambie y corre `build`.
- **Terminado cuando:**
  - [x] CI levanta PostgreSQL y corre el equivalente a `npm run test:api`.
  - [x] 0 tests salteados por falta de base.
  - [x] `npm run typecheck` y `npm run build` también corren en CI.

### B6 — Cobro del SaaS manual (PARCIAL)

- **Problema original:** cobro/suspensión 100% manual.
- **Estado actual (código):** registro manual de pagos (`subscription_payments`), historial con edición/anulación controlada, extensión/recalculo de `paid_until`, cálculo de estado de licencia (`billingState`), alerta en `/general` de vencidos/por vencer y job de billing (`runGymBilling`) que recuerda/suspende y audita (cron y ejecución manual desde `/general`).
- **Terminado cuando:**
  - [x] Historial de pagos por gimnasio.
  - [x] Suspensión automática al pasar la gracia (con auditoría; aviso por email best-effort).
  - [x] Vista en `/general` de vencidos y por vencer.
  - [x] Recordatorio pre-vencimiento con canal y monitoreo: `runGymBilling` registra `notified`/`notificationReason` en la auditoría (`gym.billing_due_soon`, `gym.billing_suspended`), distingue fallos de envío de proveedor no configurado y expone contadores en el cron y en `POST /api/general/billing/run` (auditoría `gym.billing_run`). Botón «Ejecutar ahora» en `/general` para evidencia operativa.
  - [x] Conciliación/gestión: edición (`PATCH /api/general/gyms/:id/payments/:paymentId`) y anulación (`POST .../void`, con motivo y sin borrar historial) recalculan `paid_until`; historial muestra estado, notas y motivo; auditoría `subscription_payment.updated` / `.voided`.
  - [x] Datos de transferencia informativos: `platform_settings` y columnas en `gyms`; `GET/PUT /api/general/payment-info`, `GET/PUT /api/gym/payment-info`, `GET /api/gym/platform-payment-info` y `GET /api/me/payment-info`. Solo muestran alias/CBU/CVU/titular/notas; no registran pagos ni cobran automáticamente.
  - [ ] Export de pagos aún no implementado (el pendiente quedó reducido a esa mejora).

### B7 — Onboarding de gimnasios manual

- **Problema:** solo `super_admin` crea gimnasios; no hay autoservicio ni checklist de alta.
- **Por qué bloquea:** cada cliente nuevo depende de vos.
- **Dónde:** `src/server/modules/general/`, `src/client/pages/GeneralPage.tsx`.
- **Terminado cuando:**
  - [ ] Alta de gimnasio con admin inicial y datos mínimos en un flujo.
  - [ ] Checklist de puesta en marcha (plan, portal, contraseña, primer socio).

### B8 — Política de datos sensibles de salud (HECHO)

- **Problema:** había aviso en UI y `member_health` guardaba condiciones, lesiones, medicación y apto médico, pero sin retención, exportación, borrado ni consentimiento versionado.
- **Por qué importa:** son datos sensibles; sin política no se puede ofrecer con tranquilidad.
- **Dónde:** `src/server/modules/members/`, `src/server/modules/audit/`, `docs/POLITICA_DATOS_SALUD.md`.
- **Terminado cuando:**
  - [x] Consentimiento explícito con fecha y versión del texto. El panel muestra el texto versionado (`HEALTH_CONSENT_VERSION`) y guarda `consent_signed_at` + `consent_version` en `member_health` (migración `20261212000000_health_consent_version.sql`). Si cambia la versión, se pide firmar de nuevo.
  - [x] Exportación y borrado de salud por socio (sin romper el historial de cuotas/rutinas). Endpoints `GET /api/members/:id/health/export` y `DELETE /api/members/:id/health`; botones en la ficha del socio; auditados como `member.health.exported` y `member.health.deleted` sin guardar datos de salud.
  - [x] Retención definida y documento de política publicado en `docs/POLITICA_DATOS_SALUD.md` (activo mientras el socio esté vigente; máximo 12 meses tras archivo; exportación/borrado manuales).
- **Pendiente menor:** purga automática al vencer la retención. Hoy el borrado es manual desde el panel.

---

## Importantes

Primeros pedidos de un gimnasio que ya opera.

### Verificación rápida de ítems I (15/12/2026, por código)

- **Implementados:** I9, I10, I11, I12, I13, I14 (código), I19 parcial no: I19 sigue pendiente por foco al cerrar/Tab trap explícito.
- **Pendientes reales:** I15, I18, I19, I20.
- **I14 nota:** hay implementación (cron + recordatorios + confirmación de evento) pero falta evidencia operativa en producción.


### I9 — Importar desde planilla/CSV

- **Estado:** implementado. Requisitos exactos en `docs/IMPORTACION_DATOS.md`.
- **Problema:** no hay importación de socios, cuotas ni vencimientos.
- **Dónde:** `src/server/modules/members/`, `src/server/modules/plans/`, página de socios.
- **Terminado cuando:**
  - [x] Importación con vista previa, validación Zod y reporte de filas rechazadas.
  - [x] No duplica socios existentes (ver I11).

### I10 — Exportar datos

- **Estado:** implementado. Detalle en `docs/IMPORTACION_DATOS.md`.
- **Problema:** no hay exportación para portabilidad ni para el propio gimnasio.
- **Dónde:** módulos `members`, `plans`, `routines`, `events`.
- **Terminado cuando:**
  - [x] CSV/JSON de socios, cuotas, rutinas y eventos, filtrado por gimnasio.
  - [x] Sin datos de salud salvo pedido explícito y auditado.

### I11 — Detección y fusión de duplicados

- **Estado:** implementado. El alta admin devuelve `409` si el DNI o email ya existe (normalizado) y el detalle de socio muestra los duplicados con fusión auditada.
- **Problema:** el alta pública puede crear un socio que ya existe; no hay detección por DNI/email ni fusión.
- **Dónde:** `src/server/modules/members/`.
- **Terminado cuando:**
  - [x] Aviso al crear si DNI/email ya existe en el gimnasio.
  - [x] Fusión que conserva cuotas, rutinas y eventos, con auditoría.

### I12 — Anular cuotas/pagos con motivo y auditoría

- **Estado:** implementado. La cuota anulada conserva su historial (`status='cancelled'`, `cancelled_at`, `cancelled_by`, `cancel_reason`) y deja de contar como cuota vigente.
- **Problema:** el historial es inmutable (correcto), pero un error de carga no se puede corregir.
- **Dónde:** `src/server/modules/members/`, `src/server/modules/audit/`.
- **Terminado cuando:**
  - [x] Anulación que no borra: marca la cuota como anulada, guarda motivo y actor.
  - [x] `audit_logs` registra la anulación.

### I13 — Reset de contraseña desde el panel

- **Estado:** implementado. `POST /api/gym/users/:id/reset-password` define una temporal, revoca sesiones, obliga el cambio y audita `user.password_reset` sin la contraseña.
- **Problema:** el gym-admin no puede resetear la contraseña de un socio; depende del email de recuperación.
- **Dónde:** `src/server/modules/gym/`, `src/server/modules/members/`, portal.
- **Terminado cuando:**
  - [x] Acción de reset que invalida sesiones y obliga cambio.
  - [x] Queda en auditoría sin exponer la contraseña.

### I14 — Recordatorios automáticos (IMPLEMENTADO / validar en prod)

- **Estado:** implementado en código. Cron `GET /api/cron/reminders` (protegido por `CRON_SECRET`) ejecuta recordatorios de cuotas y billing de gimnasios; confirmación de inscripción a evento por email. Frecuencia configurable en Ajustes (`reminders_enabled`, `reminder_days_before`).
- **Dónde:** `src/server/modules/reminders/`, `src/server/modules/billing/`, `src/server/infra/email.ts`, `src/server/modules/events/`.
- **Terminado cuando:**
  - [x] Recordatorio de cuota por vencer con plantilla y frecuencia configurable.
  - [x] Confirmación de inscripción a evento.
  - [ ] Validado en producción (cron ejecutando, entrega real y monitoreo).

### I15 — Pasarela de pago de cuotas

- **Problema:** todo el cobro es registro manual.
- **Estado:** no implementado (no hay integración MercadoPago/Stripe ni webhooks de pago de cuotas).
- **Dónde:** `src/server/modules/members/`, integración externa.
- **Terminado cuando:**
  - [ ] Pago online conciliado con la cuota y con idempotencia.
  - [ ] Webhook firmado y auditado.

### I16 — Ver auditoría desde la UI

- **Estado:** implementado. `GET /api/general/audit-logs` (solo `super_admin`, paginado, filtros gimnasio/acción/actor/fecha) + vista read-only en `/general/auditoria`.
- **Problema:** `audit_logs` solo se escribe (`src/server/modules/audit/repository.ts`); no hay consulta ni pantalla.
- **Dónde:** `src/server/modules/audit/`, panel.
- **Terminado cuando:**
  - [x] Endpoint paginado con filtros por gimnasio, actor, acción y fecha.
  - [x] Vista de solo lectura para `super_admin` (la auditoría es de plataforma).

### I17 — Paginación

- **Estado:** implementado. `GET /api/members`, `GET /api/gym/events` y `GET /api/gym/users` aceptan `limit` (1–100, default 25) y `offset`, devuelven `total` + página; UI pagina Socios, Eventos, Cuentas y Auditoría con selector de 10/25/50/100 por página. Filtro `membership=missing` para «Sin cuota» en servidor.
- **Problema:** socios cortaba en `LIMIT 300` sin paginar; eventos y cuentas tenían el mismo patrón.
- **Dónde:** `members`, `events`, `gym`.
- **Terminado cuando:**
  - [x] Listados con `limit`/`offset` y total.
  - [x] UI con paginación y tests de borde.

### I18 — Cambio de email de la cuenta

- **Problema:** falta cambiar email en portal y panel.
- **Dónde:** `src/server/modules/auth/`, `src/server/modules/me/`, `src/client/pages/`.
- **Terminado cuando:**
  - [ ] Cambio con verificación por correo y sin duplicar cuentas.

### I19 — Cerrar accesibilidad de modales

- **Problema:** el modal ya usa portal, `inert` y foco inicial (`src/client/components/ui.tsx`), pero no restaura el foco al elemento que lo abrió ni cicla `Tab` de forma explícita.
- **Dónde:** `src/client/components/ui.tsx`.
- **Terminado cuando:**
  - [ ] Al cerrar, el foco vuelve al disparador.
  - [ ] `Tab`/`Shift+Tab` ciclan dentro del diálogo.

### I20 — Zona horaria en bordes

- **Problema:** hay `TZ`, pero faltan casos cerca de medianoche en cuotas y eventos.
- **Dónde:** `src/server/modules/members/`, `src/server/modules/events/`.
- **Terminado cuando:**
  - [ ] Tests de vencimiento a las 23:59 y 00:01 en la zona del gimnasio.
  - [ ] Fechas guardadas y mostradas de forma consistente.

---

## Deseables (post-lanzamiento)

- [ ] Logo/marca del gimnasio, no solo color de acento.
- [ ] Vista de adherencia a rutinas y entrenamientos para el admin.
- [ ] Roles/permisos granulares (hoy `super_admin`, `admin`, `member`).
- [ ] Multi-sucursal.
- [ ] Recibo/comprobante imprimible.
- [ ] Offline de escritura y para el panel `admin`/`super_admin`. La PWA instalable (todos los roles), el portal del socio offline de solo lectura y la verificación automática de la fase 5 ya están implementados; faltan las pruebas manuales en dispositivos (`docs/PLAN_PWA_OFFLINE.md`).

---

## Orden sugerido

```
B5 (CI) → B2 (dominio propio) → B3 (automatizar + copia externa) → B8 (salud)
      ↘ B4 (rate limit)   ↘ B6/B7 (cobro y onboarding)

Después: I9/I10 (import/export) → I11/I12 (duplicados y anulaciones)
         → I13/I16/I17 (soporte diario) → I14/I15 (automatización y cobro)
```

Dependencias:

- B5 primero: sin tests de API en CI, el resto se rompe en silencio.
- B2 antes de B1: el alta sin email verificado deja cuentas irrecuperables.
- I11 antes de I9: importar sin detectar duplicados empeora el problema.
  (Mitigado: la importación ya detecta y omite duplicados por DNI/email; la
  fusión de duplicados de I11 sigue pendiente.)
- I12 depende de I16 para que la anulación se pueda ver.

---

## Verificación al cerrar cada ítem

```bash
npm run typecheck
npm test
TEST_DATABASE_URL='postgres://...' npm test   # API contra PostgreSQL de prueba
# o, con .env.test.local configurado:
npm run test:api
npm run build
# Si hubo SQL:
npm run migrations:generate
git status --short
```

Reglas: no loguear datos de salud, contraseñas ni tokens; SQL parametrizado; entrada validada con Zod; el historial no se borra, se archiva o anula con auditoría.
