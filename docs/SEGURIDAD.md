# Seguridad del sistema — documentación completa

**Propósito:** reunir en un solo lugar el modelo de seguridad de `gimnasio-mvp`: autenticación, autorización, aislamiento multi-gimnasio, protecciones web, datos sensibles, base de datos, secretos, integraciones, operación, pruebas y respuesta a incidentes.

**Última actualización:** 22 de diciembre de 2026.

> Documentos relacionados:
> - `docs/AUDITORIA_SEGURIDAD.md`: alcance, hallazgos y evidencias de la auditoría/pentesting.
> - `docs/POLITICA_DATOS_SALUD.md`: política de datos de salud y retención.
> - `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`: operación, despliegue y arquitectura.
> - `src/server/AGENTS.md`: reglas de implementación del servidor.

---

## 1. Principios

- **Mínimo privilegio:** cada rol accede solo a lo que necesita; el `super_admin` no ve datos de socios.
- **Aislamiento por gimnasio:** toda consulta de datos de negocio se filtra por `gym_id` del actor autenticado.
- **Defensa en profundidad:** validación Zod, SQL parametrizado, RBAC, CSRF, rate limit, RLS y auditoría.
- **Historial inmutable:** se archiva, versiona y anula con motivo; no se borra historial de negocio.
- **Datos de salud sensibles:** no se loguean, no se guardan en auditoría y se exportan/borran solo con autorización.
- **Fallar cerrado:** en producción, webhook y cron sin secreto no se abren.
- **Todo cambio sensible deja test de regresión.**

---

## 2. Modelo de amenazas

### 2.1 Activos

- Credenciales, sesiones y dispositivos confiables.
- Datos personales de socios y datos de salud.
- Cuotas, pagos manuales, rutinas y eventos.
- Aislamiento entre gimnasios (inquilinos).
- Panel de plataforma (`super_admin`), panel del gimnasio (`admin`) y portal del socio (`member`).
- Backups cifrados y secretos de integración (Brevo, cron, base de datos).

### 2.2 Actores y superficies

| Actor | Superficie principal | Riesgo esperado |
| --- | --- | --- |
| Anónimo | `/api/auth/*`, `/api/health`, webhook, cron, estáticos | Fuerza bruta, enumeración, CSRF, abuso de endpoints |
| `member` sin gimnasio | `/api/me/*` | Acceso a datos de gimnasios, fuerza bruta de contraseña de portal |
| `member` | Portal del socio | IDOR, escalada a admin, acceso a datos de otros socios |
| `admin` | Panel del gimnasio | Acceso a otro gimnasio, escalada a `super_admin`, mass assignment |
| `super_admin` | Panel de plataforma | Acceso indebido a datos de socios, abuso de gestión de gimnasios |
| Integraciones | Webhook Brevo, cron | Replay, token filtrado, ejecución no autorizada |
| Operador/infra | Vercel, VPS, PostgreSQL, backups | Fuga de secretos, backup sin cifrar, RLS deshabilitado |

---

## 3. Autenticación

### 3.1 Contraseñas

- Hash con **scrypt** (`N=16384`, `r=8`, `p=1`), sal aleatoria de 16 bytes y formato `scrypt$sal$hash`.
- Comparación con `timingSafeEqual`.
- Contraseñas mínimas de 8 caracteres y máximas de 200 (Zod).
- No se guardan contraseñas en texto plano ni en logs/auditoría.
- `scripts/hash-password.ts` permite generar `OWNER_PASSWORD_HASH` / `SUPER_ADMIN_PASSWORD_HASH`; se recomienda hash en producción antes que contraseña en texto.

### 3.2 Sesiones

- Cookie `gym_session` con **token opaco aleatorio** (32 bytes base64url); en base se guarda solo su **sha256**.
- Duración: **12 horas**; revocable.
- Atributos: `HttpOnly`, `SameSite=Lax`, `Secure` en producción, `Path=/`.
- `requireAuth` valida la sesión, el estado del usuario y el acceso del gimnasio (licencia/portal), y deja `request.actor = { id, role, gymId, memberId }`.
- Se revocan sesiones al:
  - cerrar sesión,
  - cambiar/restablecer contraseña,
  - reset administrativo o `mustChangePassword`,
  - deshabilitar la cuenta,
  - suspender el gimnasio,
  - cambiar un admin de gimnasio.
- `SESSION_SECRET` (mínimo 32 caracteres) es obligatoria por configuración; la sesión no se firma, es un token opaco hasheado.

### 3.3 Login y verificación de dispositivo

- Login por email + contraseña.
- Los socios (`member`) inician sesión directo.
- `admin` y `super_admin` en un navegador nuevo requieren **verificación por email**:
  - desafío de un solo uso, válido **15 minutos**;
  - el navegador que pidió el login guarda `gym_login_pending` y reclama la sesión al confirmarse;
  - tras verificar, se entrega `gym_device` (dispositivo confiable, **365 días**) para no repetir la verificación;
  - el reset de contraseña revoca los dispositivos confiables.
- Si la entrega del correo falla, el acceso de admin no se bloquea (decisión operativa); queda auditado `auth.login_verification_delivery_failed`.
- El enlace de verificación se construye con el `Host` real de la request, no con `X-Forwarded-Host`.

### 3.4 Bloqueo y anti-fuerza bruta

- **Lockout por cuenta:** 5 intentos fallidos → bloqueo 15 minutos (`users.failed_attempts` / `locked_until`).
- El mensaje de error es siempre **«Email o contraseña incorrectos»**, exista o no la cuenta (no enumeración por login).
- Rate limits compartidos en PostgreSQL (sirven con múltiples instancias/serverless):

| Endpoint | Límite producción | Ventana |
| --- | --- | --- |
| `POST /api/auth/login` | 20 | 15 min por IP |
| `POST /api/auth/login/verify` | 20 | 15 min por IP |
| `POST /api/auth/register` | 20 (comparte el de login) | 15 min por IP |
| `POST /api/auth/password-reset` | 5 | 60 min por IP |
| `POST /api/auth/password-reset/confirm` | 20 | 15 min por IP |
| `POST /api/me/join-gym` | 10 | 15 min por IP |
| `GET /api/auth/login/pending` | Sin límite (polling corto del navegador) | — |

- En `NODE_ENV=test` los límites se elevan (1000) para no interferir con la suite.

### 3.5 Recuperación de contraseña

- Respuesta uniforme: no revela si el email existe.
- Token aleatorio de un solo uso, válido **1 hora**, guardado hasheado.
- Cooldown de **60 segundos** por cuenta para evitar bombardeo de correos.
- El enlace usa `APP_URL` (no el host de la request).
- Al completar: se revocan todas las sesiones y dispositivos.
- Entrega vía Brevo; los rebotes se auditan sin exponer el email.

### 3.6 Ciclo de vida de la cuenta de socio

- Registro público «cuenta primero»: la cuenta puede existir sin gimnasio.
- Unión a gimnasio con contraseña del portal; vincula/reactiva ficha existente por email o DNI sin duplicar.
- Baja con cuota vigente: archiva la ficha, desvincula la cuenta y conserva historial.
- Eliminación de cuenta: exige contraseña, no tener gimnasio y borra usuario/sesiones; conserva ficha archivada e historial.

---

## 4. Autorización y aislamiento

### 4.1 Roles

| Rol | Alcance | Puede | No puede |
| --- | --- | --- | --- |
| `super_admin` | Plataforma (`/general`) | Gimnasios, admins, pagos SaaS, billing, auditoría global | Datos de socios, rutinas, cuotas, salud |
| `admin` | Su gimnasio | Socios, cuotas, rutinas, eventos, portal, cuentas de socios, auditoría de su gimnasio | Panel de plataforma, datos de otro gimnasio, `/api/me/*` de socio |
| `member` | Su cuenta y gimnasio | Perfil, rutinas propias, entrenamientos, eventos, cuota, datos de pago del gimnasio | Rutas de admin o plataforma, datos de otros socios |

### 4.2 Orden de middlewares (fuente de verdad: `src/server/app.ts`)

```text
helmet → express.json (3 MB) → pino-http
→ /api/health
→ /api/webhooks (token Brevo)
→ /api/cron (CRON_SECRET)
→ requireSameOrigin (CSRF)
→ /api/auth
→ requireAuth
→ requirePasswordChanged
→ rutas por rol: /api/me, /api/general, /api/gym, admin
→ 404 API
→ estáticos + fallback SPA
→ manejador de errores
```

No reordenar sin revisar el impacto en CSRF y autenticación.

### 4.3 Aislamiento multi-gimnasio

- `requireAuth` ejecuta el request dentro de `runWithTenant(actor.gymId)` (`AsyncLocalStorage`).
- Los repositorios obtienen el gimnasio con `getDefaultGymId()`; dentro de un request autenticado devuelve el del actor.
- Regla de código: **toda** consulta de datos de negocio debe filtrar por `gym_id`; las tablas relacionadas también (por ejemplo `p.id = ... AND p.gym_id = ...`).
- El `super_admin` no tiene `gymId` y no entra a rutas de datos de socios.
- Las operaciones del sistema sin actor (seed, migraciones, cron) usan el gimnasio por defecto de `GYM_SLUG`; por eso el cron no debe exponer datos por gimnasio sin control explícito.
- `parseId()` rechaza IDs no enteros o ≤ 0.

### 4.4 Matriz de pruebas de autorización

La suite `tests/security.test.ts` verifica:

- anónimo → 401 en endpoints protegidos;
- `member` → 403 en `/api/members`, `/api/gym/*`, `/api/general/*`;
- `admin` → 403 en `/api/general/*` y `/api/me/*`;
- `super_admin` → 403 en datos de socios y `/api/gym/*`;
- IDOR entre dos gimnasios: socios, salud, cuotas, duplicados, rutinas/PDF y cuentas → 404;
- mass assignment en perfil: `role`, `gymId`, `memberId`, `status` se descartan.

---

## 5. Protecciones web

### 5.1 Cabeceras (Helmet)

- `X-Powered-By` deshabilitado.
- CSP: `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src 'self' data:`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`.
- `X-Content-Type-Options: nosniff` y resto de defaults de Helmet.
- El HTML de entrada se sirve con `Cache-Control: no-store`.
- El fallback SPA solo responde navegación HTML; un asset faltante devuelve 404, no `index.html`.

### 5.2 CSRF

- `requireSameOrigin` protege todos los métodos que no son `GET`/`HEAD`/`OPTIONS` bajo `/api`.
- Rechaza `Sec-Fetch-Site: cross-site`.
- Si hay `Origin`, debe coincidir con el `Host` real y el protocolo de la request.
- **No confía en `X-Forwarded-Host`** (un cliente podría falsificarlo junto con `Origin`).
- Las cookies son `SameSite=Lax`, lo que agrega una segunda barrera.
- Webhook y cron se montan antes del CSRF porque no usan sesión y se autentican con bearer token.

### 5.3 CORS y orígenes

- No hay CORS abierto; la API es same-origin.
- `APP_URL` define el origen canónico y se suma a `allowedOrigins` junto con los locales de desarrollo.
- Detrás de un proxy real, revisar `trust proxy` y que el proxy sobrescriba headers de forwarding.
- Al cambiar de dominio, actualizar `APP_URL` y probar escrituras (403 `CSRF` es el síntoma típico).

### 5.4 Límites y validación

- Body JSON máximo **3 MB**.
- Toda entrada se valida con **Zod** (`src/shared/schemas.ts`) y `parseBody`/`parseQuery`/`parseId`.
- Paginación con límites y offsets validados.
- Los errores de validación devuelven `400 VALIDATION_ERROR` sin detalles internos.

### 5.5 Manejo de errores

- Formato uniforme `{ error: { code, message, details? } }`.
- `AppError` esperados se loguean como warning; los inesperados como error.
- Al cliente se devuelve un mensaje genérico `INTERNAL_ERROR`; nunca stack, SQL ni datos sensibles.

---

## 6. Inyección y contenido

- **SQL:** todas las consultas usan parámetros (`$1`, `$2`, …). Los filtros/orden dinámicos se construyen solo con columnas controladas por código, nunca con input directo.
- **XSS:** React escapa por defecto; no se usa `dangerouslySetInnerHTML` en las vistas revisadas. Las CSP restringen scripts.
- **CSV:** `src/server/domain/csv.ts` neutraliza con `'` los textos que empiezan con `=`, `+`, `-`, `@` (incluido espacio/tab/CR previo) para evitar inyección de fórmulas en Excel/LibreOffice. Los números no se alteran.
- **XLSX:** se genera con ExcelJS a partir de valores; no se leen archivos subidos por usuarios.
- **PDF:** el nombre de archivo se normaliza a caracteres seguros antes de `Content-Disposition`.
- **Importación CSV:** parser propio, límites de schema, vista previa y reporte de filas rechazadas; no ejecuta fórmulas.
- **IDs:** `parseId()` evita IDs negativos, decimales o strings inyectadas.

---

## 7. Datos sensibles y privacidad

### 7.1 Datos de salud

- Tabla `member_health` con condiciones, lesiones, medicación, apto médico y notas.
- Consentimiento explícito versionado (`consent_signed_at`, `consent_version`).
- Acceso solo para el `admin` del gimnasio dueño del socio.
- Exportación y borrado desde el panel; ambos auditados **sin guardar los datos**.
- No se loguean ni se devuelven en errores.
- Retención y obligaciones: ver `docs/POLITICA_DATOS_SALUD.md`.
- Purga automática al vencer retención: pendiente (hoy es manual).

### 7.2 Auditoría

- `audit_logs` registra acciones sensibles: auth, socios, cuotas, rutinas, eventos, portal, billing, exportaciones, borrados.
- Metadata solo con IDs, estados, importes y motivos; **nunca** contraseñas, tokens ni datos de salud.
- La vista global de auditoría es exclusiva de `super_admin`; el `admin` no accede a `/api/general/audit-logs`.
- La auditoría conserva historial aunque se elimine un gimnasio (`gym_id` queda `NULL`).

### 7.3 Logs

- `pino` estructurado; `pino-http` con request ID y sin body sensible.
- Prohibido loguear: contraseñas, tokens, cookies, datos de salud, credenciales de DB.
- En tests el nivel es `silent` para no ensuciar salida ni filtrar datos.

### 7.4 Exportaciones

- Solo `admin` autenticado de su gimnasio.
- Todas filtran por `gym_id`.
- No incluyen salud salvo endpoint explícito y auditado.
- CSV neutralizado contra fórmulas (ver §6).

---

## 8. Base de datos

### 8.1 PostgreSQL y RLS

- PostgreSQL vía `DATABASE_URL`; SQL crudo parametrizado (`pg`).
- Todas las tablas de aplicación tienen **RLS activado** (la última faltante, `platform_settings`, se corrigió en `20261222000000_platform_settings_rls.sql`).
- `schema_migrations` es interna y no requiere RLS.
- El backend conecta con el rol dueño/directo, que **no pasa por RLS**; RLS bloquea el acceso por la Data API de Supabase.
- Si se expone la Data API de Supabase, no usar claves públicas/service role en el frontend; el frontend solo habla con esta API.

### 8.2 Migraciones

- SQL en `supabase/migrations/*.sql`.
- El build embebe las migraciones en `src/server/infra/db/migrations.generated.ts` (generado).
- Tras tocar SQL: `npm run migrations:generate`, confirmar el archivo generado y correr `typecheck`, tests y build.
- Toda tabla nueva debe incluir `enable row level security` en su migración.

### 8.3 Backups

- `pg_dump` comprimido con gzip y cifrado **AES-256-GCM**; clave derivada con scrypt desde `BACKUP_ENCRYPTION_KEY` (mínimo 16 caracteres).
- Formato versionado con magic `GYMBK1`, sal e IV aleatorios.
- Retención: **30 diarios + 12 mensuales**.
- Alerta por fallo vía Brevo o `BACKUP_ALERT_WEBHOOK_URL`.
- `npm run db:restore-drill` compara conteos de tablas críticas.
- Pendiente operativo en VPS: timer automático y copia externa (Storage Box/S3). Estado en `docs/PENDIENTES_LANZAMIENTO_MVP.md` (B3).

---

## 9. Integraciones

### 9.1 Webhook de Brevo

- `POST /api/webhooks/brevo`.
- Requiere `Authorization: Bearer <BREVO_WEBHOOK_TOKEN>` comparado con `timingSafeEqual`.
- Sin token configurado o token inválido → 401 (falla cerrado).
- Se monta antes de CSRF/auth porque Brevo no tiene sesión.
- Solo registra eventos de entrega/rebote en auditoría sin exponer el email.

### 9.2 Cron de recordatorios/billing

- `GET /api/cron/reminders` protegido con `CRON_SECRET` (mínimo 16 caracteres).
- En producción, si falta el secreto responde **503** (falla cerrado).
- En desarrollo/test sin secreto queda abierto a propósito para poder probarlo; nunca desplegar así.
- Ejecuta recordatorios de cuotas y billing con auditoría de contadores.

### 9.3 Email transaccional (Brevo)

- En producción son obligatorias `BREVO_API_KEY`, `EMAIL_FROM` y `BREVO_WEBHOOK_TOKEN`; el arranque falla si faltan.
- El enlace de reseteo usa `APP_URL`; el de verificación de login usa el `Host` real de la request.
- Sin proveedor en desarrollo, el envío se omite y no se considera fallo de auditoría.

---

## 10. Secretos y configuración

### 10.1 Variables de seguridad

| Variable | Uso | Regla |
| --- | --- | --- |
| `DATABASE_URL` | Conexión PostgreSQL | Secreto; nunca en cliente ni logs |
| `DATABASE_SSL` | Forzar SSL | Detección automática; Supabase con SSL |
| `SESSION_SECRET` | Configuración de sesión | ≥ 32 caracteres |
| `OWNER_PASSWORD_HASH` / `SUPER_ADMIN_PASSWORD_HASH` | Credenciales iniciales | Preferir hash; no commitear |
| `COOKIE_SECURE` | Forzar `Secure` | `true` en producción |
| `APP_URL` | Origen canónico | URL pública real |
| `BREVO_API_KEY`, `EMAIL_FROM`, `BREVO_WEBHOOK_TOKEN` | Email/webhook | Obligatorias en producción |
| `CRON_SECRET` | Protección del cron | Obligatoria en producción |
| `BACKUP_ENCRYPTION_KEY` | Cifrado de backups | ≥ 16 caracteres, fuera del repo |
| `BACKUP_ALERT_EMAIL` / `BACKUP_ALERT_WEBHOOK_URL` | Alertas de backup | Opcionales recomendadas |

### 10.2 Reglas

- `.env`, `.env.local`, `.env.*.local` y `.vercel/` están fuera de git; solo se versiona `.env.example`.
- No imprimir valores de `.env*` en logs, consolas compartidas ni capturas.
- Rotar cualquier secreto que haya quedado expuesto; rotar también sesiones/dispositivos si aplica.
- No editar `package-lock.json` a mano; usar `npm` para cambios de dependencias.
- No commitear `public/`, `dist/`, `data/` ni `migrations.generated.ts` editado a mano.

---

## 11. Operación y despliegue

### 11.1 Desarrollo y producción

- Local: `npm run dev` (API `:3000`, cliente `:5173`, proxy `/api`).
- Build: `npm run build`; producción: `npm start` o Vercel/Docker.
- En Vercel el runtime define `TZ=:UTC`; las fechas de negocio usan `APP_TZ` o el default del proyecto.
- `trust proxy = 1`; asegurar que el proxy real sobrescriba `X-Forwarded-*`.

### 11.2 Checklist de despliegue seguro

- [ ] `NODE_ENV=production`.
- [ ] `APP_URL` con el dominio público real y HTTPS.
- [ ] `COOKIE_SECURE=true`.
- [ ] Secretos cargados en el proveedor (Vercel/VPS), no en el repo.
- [ ] `CRON_SECRET`, `BREVO_WEBHOOK_TOKEN` y `BREVO_API_KEY` configurados.
- [ ] `BACKUP_ENCRYPTION_KEY` configurada y backup automático activo.
- [ ] Migraciones aplicadas, incluida la de RLS.
- [ ] RLS confirmado en todas las tablas de aplicación.
- [ ] `npm run typecheck`, tests y build en verde.
- [ ] Backup reciente y restore drill hecho.
- [ ] Revisar logs sin datos sensibles ni errores 500 repetidos.

### 11.3 Docker y base de datos

- El contenedor de producción sirve API y cliente en el mismo puerto.
- PostgreSQL debe ser accesible por red privada; no exponer el puerto públicamente.
- En Supabase, el backend usa la conexión directa; la Data API queda bloqueada por RLS.

---

## 12. Pruebas de seguridad

### 12.1 Suites

| Archivo | Qué cubre |
| --- | --- |
| `tests/security.test.ts` | RLS, matriz de roles, CSRF con `X-Forwarded-Host`, enumeración de login, rate limit de join-gym, IDOR entre gimnasios, mass assignment, sesión revocada, salud en auditoría, CSV, headers, IDs maliciosos |
| `tests/unit.test.ts` | Hash de contraseñas, comparación segura, CSV/neutralización de fórmulas, parser de importación, backups |
| `tests/api.test.ts` | Auth, sesiones, roles, lockout, rate limit compartido, ciclo de cuenta, eventos, auditoría, pagos |

### 12.2 Comandos

```bash
npm run typecheck
npm test                 # unitarios + API (API se saltea sin TEST_DATABASE_URL)
npm run test:api         # API contra PostgreSQL de prueba
npm run build
```

Para una verificación repetible sobre PostgreSQL local persistente, recrear el schema de prueba antes de correr la suite:

```bash
docker exec gimnasio-test-db psql -U gimnasio -d gimnasio_test \
  -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
npm run test:api
```

### 12.3 CI

`.github/workflows/ci.yml` levanta PostgreSQL 17, ejecuta `typecheck`, `npm test` con `TEST_DATABASE_URL`, verifica que `migrations.generated.ts` no cambie y corre `build`.

### 12.4 Auditoría vigente

Resultado de la última pasada en `docs/AUDITORIA_SEGURIDAD.md`:

- **H1 (Alta):** RLS faltante en `platform_settings` → corregido.
- **H2 (Media):** inyección de fórmulas en CSV → corregido.
- **H3 (Media):** fuerza bruta en `join-gym` → rate limit agregado.
- **H4 (Baja/Media):** enumeración de cuentas en login → mensaje uniforme.
- **H5 (Baja/Media):** bypass de CSRF con `X-Forwarded-Host` → corregido.
- **H6 (Alta, dependencia):** `exceljs → unzipper/uuid`; riesgo residual aceptado porque solo se escribe XLSX y no se leen ZIPs de terceros.

Pendiente para próximas pasadas: ZAP/Burp contra preview y revisión dinámica del frontend en navegador.

---

## 13. Riesgos residuales conocidos

| Riesgo | Estado | Mitigación |
| --- | --- | --- |
| `exceljs` con `unzipper`/`uuid` vulnerables (npm audit) | Abierto | Solo escritura XLSX; actualizar cuando haya fix upstream |
| Purga automática de salud al vencer retención | Pendiente | Borrado manual desde el panel |
| Backup automático y copia externa en VPS | Pendiente operativo | Timer + copia a Storage Box/S3 |
| Enumeración por `409` en registro público | Aceptado/diseño | Evaluar respuesta genérica con verificación por email |
| Acceso admin sin segundo factor si falla el envío de correo | Aceptado | Requiere contraseña válida; audita el fallo |
| Sin MFA obligatorio (TOTP/WebAuthn) para admins | Mejora futura | Hoy hay verificación por email en dispositivo nuevo |
| Sin CSP con nonce/hash para estilos | Bajo | `style-src 'unsafe-inline'` por Tailwind/estilos actuales |

---

## 14. Respuesta a incidentes (runbook)

1. **Detectar y registrar:** revisar `audit_logs`, logs de pino, alertas de backup/billing y reportes de usuarios. Guardar evidencia (IDs, timestamps, requests) sin copiar datos de salud ni secretos.
2. **Contener:**
   - suspender el gimnasio afectado desde `/general` (revoca sesiones),
   - deshabilitar la cuenta comprometida,
   - resetear contraseñas para revocar sesiones y dispositivos,
   - si hay abuso por IP, bloquear en el proxy/firewall,
   - rotar `CRON_SECRET`, `BREVO_WEBHOOK_TOKEN`, `BREVO_API_KEY`, credenciales de DB o `BACKUP_ENCRYPTION_KEY` según el alcance.
3. **Evaluar impacto:** qué datos y gimnasios se vieron afectados; si incluye datos personales/salud, evaluar obligaciones legales y notificación (asesoría legal).
4. **Erradicar:** corregir la causa con test de regresión, migración de RLS si faltó, revisar consultas sin `gym_id`.
5. **Recuperar:** restaurar desde backup cifrado si hay pérdida/corrupción; validar con `npm run db:restore-drill`.
6. **Cerrar:** documentar en `docs/AUDITORIA_SEGURIDAD.md`, rotar secretos pendientes y agregar controles preventivos.

> Los backups cifrados pueden contener datos ya borrados; al rotar la clave, definir si se re-cifran o se dejan expirar según retención.

---

## 15. Checklist para cambios de código

- [ ] Toda entrada nueva usa Zod (`parseBody`, `parseQuery`, `parseId`).
- [ ] Toda consulta de negocio filtra por `gym_id`.
- [ ] La ruta define `requireRole` correcto y el módulo respeta el orden de `app.ts`.
- [ ] No se agregan campos de rol/gym/member/importes históricos a schemas de perfil.
- [ ] Endpoints sensibles nuevos tienen rate limit y auditoría.
- [ ] No se loguean contraseñas, tokens, cookies ni datos de salud.
- [ ] Tablas nuevas incluyen RLS y migración generada.
- [ ] Exportaciones/archivos neutralizan fórmulas y nombres inseguros.
- [ ] Se agregó un test en `tests/security.test.ts` o el suite correspondiente.
- [ ] `npm run typecheck`, `npm test`/`test:api` y `npm run build` en verde.
- [ ] Documentación actualizada (`SEGURIDAD.md`, `AUDITORIA_SEGURIDAD.md` o guía operativa según el cambio).

---

## 16. Referencias

- `src/server/app.ts` — orden de middlewares, Helmet, CSP, errores.
- `src/server/modules/auth/` — login, sesiones, cookies, locks, reset, verificación.
- `src/server/modules/auth/middleware.ts` — `requireAuth`, `requireRole`, CSRF.
- `src/server/infra/db/tenant.ts` — aislamiento por gimnasio.
- `src/server/infra/rate-limit-store.ts` — rate limit compartido.
- `src/server/infra/backup.ts` — cifrado, retención y restore.
- `src/server/modules/audit/` — auditoría.
- `src/server/domain/csv.ts` — neutralización de fórmulas.
- `supabase/migrations/` — esquema, RLS y migraciones.
- `tests/security.test.ts`, `tests/api.test.ts`, `tests/unit.test.ts` — regresiones.
- `.github/workflows/ci.yml` — verificación continua.
- `docs/POLITICA_DATOS_SALUD.md`, `docs/AUDITORIA_SEGURIDAD.md`, `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`.
