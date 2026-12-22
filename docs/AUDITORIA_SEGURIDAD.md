# Auditoría de ciberseguridad — plan y ejecución

**Propósito:** documentar el alcance, la metodología y los resultados de la auditoría de seguridad de `gimnasio-mvp`, con pentesting guiado por la API y tests adversariales automatizados que queden en el CI.

**Última actualización:** 22 de diciembre de 2026.

> Reglas del proyecto que aplican: no se tocan datos reales ni producción; los datos de salud son sensibles y no se loguean ni se exponen en auditoría; toda entrada se valida con Zod y todo SQL es parametrizado. Los cambios de código se verifican con `npm run typecheck`, `npm test` (o `npm run test:api`) y `npm run build`.
>
> Documentación operativa completa de seguridad: `docs/SEGURIDAD.md`.

---

## 1. Alcance

### 1.1 Activos

- API Express y orden de middlewares (`src/server/app.ts`).
- Autenticación, sesiones, cookies, dispositivo confiable y recuperación de contraseña (`src/server/modules/auth/`).
- Autorización por rol (`requireRole`) y aislamiento multi-gimnasio (`src/server/infra/db/tenant.ts`, consultas por `gym_id`).
- Webhooks de Brevo y cron de recordatorios/billing.
- Importación/exportación CSV/JSON, PDF de rutinas, datos de salud (`member_health`) y auditoría.
- Base PostgreSQL/Supabase (RLS, grants, backups cifrados).
- Frontend React, dependencias npm, configuración de despliegue (Vercel/Docker) y variables de entorno.

### 1.2 Entorno

- **Local + PostgreSQL de prueba** (`TEST_DATABASE_URL` / `.env.test.local`), datos sintéticos.
- Se crean dos gimnasios de prueba con socios, admins, cuotas, rutinas, eventos y datos de salud para probar aislamiento.
- **No se ejecuta pentesting contra producción** ni con credenciales reales.

### 1.3 Roles y actores de prueba

| Actor | Descripción |
| --- | --- |
| Anónimo | Sin cookie de sesión. |
| `member` sin gimnasio | Cuenta registrada que aún no eligió gimnasio. |
| `member` A / B | Socios de gimnasios distintos. |
| `member` A2 | Segundo socio del mismo gimnasio que A. |
| `admin` A / B | Administradores de gimnasios distintos. |
| `super_admin` | Administrador de plataforma, sin gimnasio. |
| Cron sin token / con token inválido | Acceso a `/api/cron/reminders`. |
| Webhook sin token / con token inválido | Acceso a `/api/webhooks/brevo`. |

---

## 2. Metodología y fases

### Fase 0 — Preparación

- Congelar el commit auditado en una rama.
- Levantar PostgreSQL de prueba y generar un seed con dos gimnasios y datos sintéticos.
- Armar la matriz rol × endpoint a partir de `src/server/modules/*/routes.ts` y el orden de `app.ts`.

### Fase 1 — Revisión estática y de configuración

- **Auth/sesión:** atributos de cookie (`HttpOnly`, `Secure`, `SameSite`), expiración, revocación, hash de tokens, `scrypt`, lockout, desafío de dispositivo.
- **Control de acceso:** queries sin filtro de `gym_id`, IDs de `params`/body sin verificación de pertenencia, rutas fuera de `runWithTenant` (cron, seed, `super_admin`).
- **CSRF/CORS:** `requireSameOrigin`, peticiones sin `Origin`, `Sec-Fetch-Site`, `Host`/`X-Forwarded-*`, `trust proxy`.
- **Validación:** Zod en body/query/params, límites de tamaño, paginación.
- **Inyección:** SQL parametrizado, filtros/orden dinámicos, CSV/Excel (fórmulas), PDF, XSS en React, open redirect en enlaces de email.
- **Secretos y logs:** `.env` fuera de git, logs pino sin contraseñas/tokens/datos de salud, errores sin stack.
- **Infra:** Helmet/CSP, RLS en todas las tablas, backups cifrados, permisos de CI.
- **Dependencias:** `npm audit` y versiones fijadas.

### Fase 2 — Pentesting automatizado y manual

- Escaneo de headers y configuración con `curl`/ZAP contra el servidor local.
- Fuzzing de API con HTTP crudo: JSON malformado, tipos inesperados, IDs inválidos, payloads grandes, métodos y content-types raros.
- Pruebas manuales de sesión, CSRF, enumeración de usuarios, fuerza bruta, replay de tokens, escalada horizontal/vertical, IDOR, mass assignment, webhooks/cron y datos sensibles.

### Fase 3 — Tests adversariales y de regresión

- Suite `tests/security.test.ts` (API contra PostgreSQL, mismo patrón que `tests/api.test.ts`) con:
  1. Matriz rol × endpoint (401/403 esperados).
  2. Aislamiento estricto entre gimnasios A/B en cada recurso con ID.
  3. IDOR: reemplazar IDs propios por ajenos en params, query y body.
  4. CSRF: sin `Origin`, `Origin` cruzado, `Sec-Fetch-Site: cross-site`, `X-Forwarded-Host` malicioso.
  5. Auth: lockout, rate limit, token de reset usado/vencido/ajeno, sesión revocada.
  6. Mass assignment: `role`, `gym_id`, `member_id`, `price_cents` histórico, `status`.
  7. Inyección: strings SQL/XSS en campos de texto y fórmulas al exportar CSV.
  8. Datos de salud: nunca en auditoría/logs; export/borrado solo autorizado.
  9. Webhook y cron sin secreto o con secreto inválido.
- Cada hallazgo corregido debe tener un test que fallaba antes del fix.

### Fase 4 — Remediación y cierre

- Clasificar hallazgos por severidad (Crítica/Alta/Media/Baja) e impacto real.
- Corregir con el cambio mínimo y su test de regresión.
- Integrar en CI: `tests/security.test.ts` dentro de `npm test` y chequeos de dependencias/secretos.
- Actualizar este documento con hallazgos, estado, evidencias y riesgos residuales.

---

## 3. Hipótesis prioritarias a verificar

1. **Tenant fallback:** consultas que no filtren por `gym_id` o corran fuera de `runWithTenant` pueden mezclar datos entre gimnasios.
2. **Origen en enlaces de email:** el login recibe un origen para construir el enlace de verificación/reseteo; verificar que no se pueda inyectar un host arbitrario (phishing).
3. **CSRF basado en `Origin`/`Host`:** `isAllowedOrigin` confía en `Host`/`X-Forwarded-*`; probar bypass sin `Origin` o con headers falsificados.
4. **Exportaciones CSV/Excel:** posible inyección de fórmulas (`=`, `+`, `-`, `@`) al abrir en planillas.
5. **RLS y roles de DB:** confirmar RLS en todas las tablas y que el backend no use una clave pública de Supabase.
6. **Logs y errores:** confirmar que pino y el manejador de errores no filtren datos de salud, tokens ni SQL.

---

## 4. Estado de ejecución

| Fase | Estado |
| --- | --- |
| Fase 0 — Preparación | Hecha: PostgreSQL 17 de prueba en `127.0.0.1:55432`, datos sintéticos por suite |
| Fase 1 — Revisión estática | Hecha sobre API, auth, tenant, RLS, exportaciones, logs y dependencias |
| Fase 2 — Pentesting manual/automatizado | Hecha la parte de API con `supertest`: CSRF, roles, IDOR, mass assignment, inyección, enumeración, rate limit, headers. No se corrió ZAP contra deployment |
| Fase 3 — Tests adversariales | `tests/security.test.ts` (16 tests) + casos unitarios de CSV; corre dentro de `npm test`/`test:api` |
| Fase 4 — Remediación y cierre | Hallazgos H1–H5 corregidos con test de regresión; H6 dependencia queda como riesgo residual |

### Hallazgos

| ID | Severidad | Hallazgo | Estado | Evidencia / regresión |
| --- | --- | --- | --- | --- |
| H1 | Alta | `public.platform_settings` se creó sin RLS (única tabla de la app sin RLS). Con la Data API de Supabase habilitada podría quedar expuesta. | **Corregido** en `supabase/migrations/20261222000000_platform_settings_rls.sql`; migraciones regeneradas. | `tests/security.test.ts` «todas las tablas de la app tienen RLS activado». |
| H2 | Media | Inyección de fórmulas en export CSV: un campo de socio que empieza con `=`, `+`, `-`, `@` (o espacio/tab/CR previo) se interpreta como fórmula en Excel/LibreOffice. | **Corregido** en `src/server/domain/csv.ts`: se antepone `'` a textos peligrosos; los números no se tocan. | `tests/unit.test.ts` «neutraliza fórmulas al exportar CSV» y `tests/security.test.ts` «la exportación CSV neutraliza fórmulas de los datos del socio». |
| H3 | Media | `POST /api/me/join-gym` validaba la contraseña del portal sin rate limit: cualquier cuenta registrada podía intentar fuerza bruta contra la contraseña de un gimnasio. | **Corregido** en `src/server/modules/me/routes.ts`: limiter con `PostgresRateLimitStore` (`member-join-gym`, 10 intentos/15 min por IP; 1000 en tests). | `tests/security.test.ts` «el rate limit de join-gym registra intentos en el store compartido». |
| H4 | Baja/Media | Enumeración de cuentas en login: un email existente con contraseña incorrecta respondía «Te quedan N intentos» y uno inexistente no. | **Corregido** en `src/server/modules/auth/service.ts`: mismo mensaje «Email o contraseña incorrectos» para ambos casos. | `tests/security.test.ts` «el mensaje de login no revela si el email existe». |
| H5 | Baja/Media | El chequeo CSRF (`requireSameOrigin`) y el origen del enlace de verificación confiaban en `X-Forwarded-Host`, falsificable por el cliente; `Origin: https://evil.example` + `X-Forwarded-Host: evil.example` pasaba el CSRF. | **Corregido** en `src/server/modules/auth/middleware.ts` y `controller.ts`: se compara contra `Host` real y `request.protocol`. | `tests/security.test.ts` «bloquea un POST con Origin cruzado y X-Forwarded-Host falsificado (CSRF)». |
| H6 | Alta (dependencia) | `npm audit --omit=dev`: `unzipper@0.10.x` (Zip Slip, alta) y `uuid@8.3.2` (moderada) vía `exceljs@4.4.0`. No hay versión 4.x corregida. | **Riesgo residual aceptado**: `exceljs` solo se usa para **escribir** `.xlsx` (nunca lee ZIPs de terceros), por lo que el vector de Zip Slip no es alcanzable hoy. Revisar/actualizar cuando haya fix upstream o migrar el export XLSX. | `npm audit --omit=dev`; uso en `src/server/modules/data/service.ts` (`writeBuffer`, sin `load`). |

#### Verificaciones sin hallazgo

- RLS activado en las 18 tablas de aplicación restantes; `schema_migrations` es interna.
- Cookies de sesión/dispositivo/pending: `HttpOnly`, `SameSite=Lax`, `Secure` en producción, 12 h de sesión, revocación en logout/reset/suspensión.
- Contraseñas con `scrypt` + sal aleatoria; comparaciones con `timingSafeEqual`; tokens opacos hasheados (sha256) en DB.
- SQL parametrizado en todos los repositorios revisados; `parseId` rechaza IDs no enteros/negativos (probado con `1 OR 1=1`).
- Matriz de roles: anónimo 401; `member` sin acceso a `/api/members`, `/api/gym/*`, `/api/general/*`; `admin` sin acceso a `/api/general/*` ni `/api/me/*`; `super_admin` sin acceso a datos de socios.
- IDOR entre dos gimnasios: socios, salud (export/borrado), cuotas, duplicados, rutinas/PDF y cuentas de socios dan 404 al admin del otro gimnasio; el socio no accede a rutinas ajenas.
- Mass assignment: `PATCH /api/me/profile` ignora `role`, `gymId`, `memberId`, `status` (Zod los descarta).
- Datos de salud: la exportación se audita sin incluir condiciones/lesiones en metadata.
- Webhook Brevo sin token o con token inválido responde 401; cron falla cerrado en producción si falta `CRON_SECRET`.
- Helmet: sin `X-Powered-By`, `X-Content-Type-Options: nosniff`, CSP con `default-src 'self'` y `frame-ancestors 'none'`.
- Secretos: revisión de `.gitignore` (`.env*` fuera salvo `.env.example`) y búsqueda de claves privadas/credenciales en el árbol sin resultados fuera de placeholders/docs.

#### Riesgos residuales / fuera de alcance de esta pasada

- Escaneo dinámico con ZAP/Burp contra un deployment de preview y revisión del frontend en navegador (XSS/DOM) quedan para una pasada posterior.
- `POST /api/auth/register` responde `409` si el email ya existe (enumeración por diseño del alta); evaluar si se acepta o se cambia por respuesta genérica con verificación por email.
- En fallo de entrega del correo de verificación, `admin`/`super_admin` ingresan sin segundo factor (decisión existente para no bloquear el panel). Requiere contraseña válida.
- `tests/api.test.ts` acumula usuarios en el gimnasio semilla entre corridas sobre una DB local persistente; para verificación repetible usar una DB de prueba limpia (como hace CI).

### Evidencias y comandos

```bash
npm run typecheck                     # OK
docker exec gimnasio-test-db psql -U gimnasio -d gimnasio_test \
  -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"   # DB de prueba limpia
npm run test:api                      # 4 archivos, 114 tests OK
npm run build                         # OK (incluye migraciones regeneradas)
npm audit --omit=dev                  # 1 high + 2 moderate (H6, exceljs/unzipper)
```

`npm run migrations:generate` se ejecutó tras agregar la migración de RLS y actualizó `src/server/infra/db/migrations.generated.ts` (17 migraciones embebidas).
