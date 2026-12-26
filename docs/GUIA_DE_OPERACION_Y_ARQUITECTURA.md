# Guía de funcionamiento, arquitectura y operación — `gimnasio-mvp`

Documentación de referencia para entender **qué hace cada parte del proyecto, por qué está ahí y cómo ejecutarlo/detenerlo en cada entorno**.

- **Última actualización de esta guía:** 24 de diciembre de 2026.
- **Última verificación operativa (Brevo y backups):** 12 de diciembre de 2026.
- **Código fuente:** `/home/herrtmalt/gimnasio-mvp`.
- **Documentos relacionados (orden recomendado):**
  - `docs/MIGRACION_FASES.md`: **estado real** de migración/deuda (fuente de verdad de avance).
  - `docs/PENDIENTES_LANZAMIENTO_MVP.md`: pendientes priorizados y criterio de terminado.
  - `README.md`: arranque rápido.
  - `docs/DOCUMENTACION_TECNICA.md`: diseño objetivo histórico; puede tener partes desactualizadas (no usar literal).
  - `docs/MOTOR_DE_RUTINAS.md`: funcionamiento detallado del generador de rutinas, catálogo y versionado.
  - `docs/SEGURIDAD.md`: documentación completa de seguridad.

> **Importante (estado actual):** el código ya no es el MVP single-user original. Hoy es multi-usuario/multi-gimnasio con PostgreSQL (`DATABASE_URL`), roles (`super_admin`, `admin`, `member`), portal de socio, eventos, importación/exportación, auditoría y backups. Algunas secciones viejas de esta guía pueden quedar atrás: ante duda, mandar `MIGRACION_FASES.md` + código.
- **Convención:** las rutas de archivo se indican relativas a la raíz del repositorio. Los comandos se ejecutan desde esa raíz.

---

## Índice

1. [Qué es (y qué no es) este proyecto](#1-qué-es-y-qué-no-es-este-proyecto)
2. [Mapa de archivos y carpetas](#2-mapa-de-archivos-y-carpetas)
3. [Arquitectura y ciclo de vida de una petición](#3-arquitectura-y-ciclo-de-vida-de-una-petición)
4. [Modelo de datos](#4-modelo-de-datos)
5. [Funcionalidades explicadas](#5-funcionalidades-explicadas)
6. [API HTTP: endpoints disponibles](#6-api-http-endpoints-disponibles)
7. [Seguridad: cómo se protege el panel](#7-seguridad-cómo-se-protege-el-panel)
8. [Dependencias y razón de cada una](#8-dependencias-y-razón-de-cada-una)
9. [Variables de entorno](#9-variables-de-entorno)
10. [Scripts de npm](#10-scripts-de-npm)
11. [Protocolos de ejecución](#11-protocolos-de-ejecución)
12. [Cómo detenerlo en cada entorno](#12-cómo-detenerlo-en-cada-entorno)
13. [Mantenimiento, backups y problemas frecuentes](#13-mantenimiento-backups-y-problemas-frecuentes)

---

## 1. Qué es este proyecto (estado actual)

Sistema de gestión para gimnasios con operación multi-gimnasio.

**Roles y acceso**
- `super_admin`: panel de plataforma (`/general`) para crear/editar/suspender gimnasios, gestionar admins y registrar pagos de suscripción. No accede a datos de socios.
- `admin`: opera un gimnasio (socios, salud, cuotas, rutinas, eventos, cuentas, import/export, ajustes/portal).
- `member`: portal del socio (rutina, cuota, entrenamiento, eventos, perfil/cambio de contraseña).

**Incluye (implementado)**
- Login por email+contraseña, sesiones en DB (`sessions`) con cookie `gym_session` httpOnly, lockout por intentos, recuperación/cambio de contraseña.
- Verificación por email para `admin`/`super_admin` al entrar desde un navegador nuevo; el navegador donde se pidió el login queda confiable para futuros ingresos. `member` no verifica.
- Registro público de socio «cuenta primero» (sin datos de gimnasio) y elección posterior del gimnasio con su contraseña de portal; vinculación anti-duplicado por email/DNI, baja con cuota vigente y eliminación de cuenta conservando el historial archivado.
- Socios, salud con consentimiento versionado, cuotas con precio histórico/anulación, rutinas versionadas (auto/manual) + PDF.
- Entrenamiento semanal/mensual del socio (`workout_logs`).
- Eventos e inscripciones.
- Auditoría (`audit_logs`), importación/exportación CSV/JSON.
- Rate limit compartido en PostgreSQL; cron de recordatorios (protegido por `CRON_SECRET`).
- Backups cifrados de PostgreSQL y restore drill.
- PWA instalable (manifest, service worker, botón «Instalar app» en login y ajustes) y portal del socio en modo offline de solo lectura con vigencia de 7 días.

**Sigue fuera de alcance / parcial**
- Cobro online de cuotas (pasarela), autoservicio completo de onboarding, paginación en todos los listados, vista de auditoría en UI, cambio de email verificado, automatización completa de operación VPS.

**Invariantes**
- El historial no se destruye: archivar, versionar rutinas, conservar precio histórico de cuotas, anular con motivo/auditoría.
- SQL parametrizado y validación Zod en entradas.
- Datos de salud sensibles: no loguear ni exponer en auditoría.

---

## 2. Mapa de archivos y carpetas

```text
gimnasio-mvp/
├── package.json                  Dependencias, scripts y motor de Node requerido
├── package-lock.json             Versiones exactas (npm ci la usa en Docker/Vercel)
├── tsconfig.json                 Configuración de TypeScript (strict, noEmit)
├── vite.config.ts                Dev server + proxy /api + build del cliente
├── vitest.config.ts              Configuración de tests (entorno node)
├── tsup.config.ts                Bundle del servidor (dist/server y dist/vercel)
├── vercel.json                   Framework, build, entrypoint y rewrites en Vercel
├── server.js                     Entrypoint que Vercel detecta como app Express
├── index.html                    Plantilla HTML del cliente (Vite la transforma)
├── Dockerfile                    Build multi-stage para producción en contenedor
├── .dockerignore / .gitignore    Qué no se copia al build / qué no se versiona
├── .env.example                  Plantilla de variables de entorno
├── supabase/migrations/          Migraciones SQL reales (fuente)
├── migrations/                   Legacy/compatibilidad (no usar como fuente principal)
├── scripts/
│   ├── migrate.ts                Aplica migraciones y cierra la DB
│   ├── seed.ts                   Migraciones + carga de planes y ejercicios
│   ├── hash-password.ts          Genera hash scrypt
│   ├── backup-db.ts              Backup cifrado PostgreSQL
│   ├── restore-drill.ts          Restore drill
│   ├── email-smoke.ts            Prueba de envío Brevo
│   └── generate-migrations.mjs   Embebe los .sql en un archivo TS del bundle
├── src/
│   ├── shared/                   Contratos compartidos cliente/servidor
│   │   ├── types.ts              Enums, etiquetas y tipos de dominio
│   │   └── schemas.ts            Esquemas Zod de entrada y validación
│   ├── server/
│   │   ├── config/env.ts         Validación de .env con Zod al arrancar
│   │   ├── domain/routines/      Motor puro de rutinas + catálogo de ejercicios
│   │   │   ├── engine.ts         Reglas, splits, filtros, prescripción y advertencias
│   │   │   └── exercises.ts      Catálogo (59 ejercicios) + tipos de patrones
│   │   ├── infra/
│   │   │   ├── db/index.ts       Pool PostgreSQL (`pg`) + helpers SQL/transacciones
│   │   │   ├── db/migrate.ts     Control de migraciones aplicadas
│   │   │   ├── db/migrations.generated.ts  SQL embebido (autogenerado)
│   │   │   ├── db/seed.ts        Carga idempotente de planes y ejercicios
│   │   │   ├── pdf/              Documento React PDF + render a Buffer
│   │   │   ├── email.ts          Brevo (transaccional)
│   │   │   ├── backup.ts         Backup/restore PostgreSQL
│   │   │   └── rate-limit-store.ts Store de rate limit en PostgreSQL
│   │   ├── modules/              Módulos por dominio (routes/controller/service/repository)
│   │   │   ├── auth/ me/ general/ gym/ members/ plans/ routines/
│   │   │   ├── events/ dashboard/ data/ reminders/ webhooks/ audit/ billing/
│   │   ├── shared/               Utilidades server: fechas, errores, mapeo, validación
│   │   ├── app.ts                Armado de Express: middlewares, rutas, estáticos, errores
│   │   └── index.ts              Arranque normal (listen) + apagado graceful
│   ├── vercel.ts                 Arranque serverless (sin listen, exporta app)
│   └── client/
│       ├── main.tsx              Punto de entrada React (#root)
│       ├── App.tsx               Providers, rutas y protección de sesión
│       ├── index.css             Tailwind 4 + estilos globales y print
│       ├── components/           Layout, vistas de rutina y UI reutilizable
│       ├── lib/                  Cliente HTTP, auth, utilidades y PWA/offline
│       ├── pages/                Login, panel, socios, planes y rutinas
│       └── pwa/service-worker.js Plantilla del service worker (el build genera public/sw.js)
├── pwa/                          Fuente de assets PWA: manifest.webmanifest e icons/ (publicDir de Vite)
├── tests/                        Unitarios + API (Vitest y Supertest)
├── public/                       Salida del build del cliente (generado, ignorado por git)
├── dist/                         Salida del build del servidor (generado)
└── data/                         Datos locales/backups (ignorados por git)
```

### Por qué esta separación

- **`src/shared`** evita que cliente y servidor tengan definiciones distintas de los mismos datos. Zod valida en el servidor y los tipos derivados se usan en React.
- **`domain`** es lógica pura: `generateRoutine()` no toca la base ni Express. Por eso se puede testear con una semilla fija y sin levantar el servidor.
- **`infra`** concentra dependencias externas (DB, PDF, email, backups, rate-limit store).
- **`modules/<nombre>`** sigue el patrón *routes → controller → service → repository*: la ruta define el wiring (URL + middlewares), el controller valida HTTP/parsea req-res, el service aplica reglas de negocio y el repository habla con SQL.
- **`src/vercel.ts`** existe porque en serverless no se llama a `app.listen()`: la plataforma invoca la app exportada.

---

## 3. Arquitectura y ciclo de vida de una petición

```mermaid
flowchart TB
    subgraph Cliente["Navegador (React 19)"]
        UI["Páginas + TanStack Query"]
    end
    subgraph Servidor["Express 5 (Node 22+)"]
        MW["Helmet → JSON → pino-http"]
        OR["requireSameOrigin (CSRF)"]
        AU["requireAuth + RBAC + tenant"]
        RT["Routes / Controllers / Services / Repositories"]
        DM["Dominio: motor de rutinas"]
        IF["Infra: PostgreSQL(pg) + PDF + email/backup"]
    end
    subgraph Datos["Persistencia"]
        DB[("PostgreSQL · DATABASE_URL")]
    end
    UI -->|"fetch /api (same-origin, cookie)"| MW --> OR --> AU --> RT
    RT --> DM
    RT --> IF --> DB
```

**Flujo típico (por ejemplo, guardar una cuota):**

1. El usuario completa el formulario en `MemberDetailPage.tsx`; `react-hook-form` valida en el cliente y `useMutation` llama a `api()` (`src/client/lib/api.ts`).
2. `api()` hace `fetch('/api/members/:id/memberships', { credentials: 'same-origin' })`. En desarrollo, Vite redirige `/api` a `http://localhost:3000` (`vite.config.ts`).
3. Express aplica `helmet`, `express.json`, `pino-http`, `requireSameOrigin` y `requireAuth` (`src/server/app.ts`).
4. `membersRouter` valida el cuerpo con `membershipInputSchema` (Zod) y llama a `addMembership()`.
5. El service verifica que el socio y el plan existan y estén activos; el repository, dentro de una transacción, marca `expired` la cuota anterior, inserta la nueva con el `price_cents` **copiado del plan** y devuelve la ficha completa.
6. TanStack Query actualiza la caché y muestra un toast con `sonner`.

**Arranque del servidor (`src/server/index.ts`):**

```text
runMigrations() → seedDatabase() → createApp() → app.listen(PORT) → logs
```

Las migraciones y el seed son **idempotentes**: se pueden ejecutar en cada reinicio sin duplicar datos. `closeDb()` se llama al recibir `SIGINT`/`SIGTERM`, con un timeout de 5 s como salvaguarda.

**Arranque en Vercel (`src/vercel.ts`):** igual, pero sin `listen()`. El módulo se evalúa en cada *cold start*, por eso migraciones y seed son seguros de repetir.

---

## 4. Modelo de datos (resumen)

El esquema real está en `supabase/migrations/*.sql` (el bundle usa `migrations.generated.ts`). El modelo ya es multi-gimnasio.

**Tablas principales (no exhaustivo)**
- `gyms`: gimnasio, estado/plan/licencia (`paid_until`, `grace_days`, `monthly_price_cents`), branding y config de portal/recordatorios.
- `users`, `sessions`: cuentas (admin/member/super_admin), password hash, lockout, sesiones revocables.
- `password_reset_tokens`: tokens de recuperación (hash, vencimiento, uso).
- `login_challenges`, `trusted_devices`: desafíos de verificación por email (hash de un solo uso, 15 min) y navegadores confiables por usuario (1 año, revocables).
- `members`, `member_health`: socio y salud (consentimiento versionado).
- `plans`, `memberships`: planes y cuotas (precio histórico, estados/anulación).
- `routines`: versiones inmutables por socio (`UNIQUE(member_id, version)`).
- `workout_logs`: registro de entrenamientos del socio.
- `events`, `event_inscriptions` (o equivalente en migraciones): eventos e inscripciones.
- `audit_logs`: auditoría de acciones.
- `rate_limit_counters`: rate limit compartido.
- `subscription_payments`: pagos de suscripción de gimnasios (plataforma).
- `platform_settings`: datos de transferencia de la plataforma (fila `id = 1`); los datos de cada gimnasio viven en columnas de `gyms`.

**Invariantes clave**
- No borrar historial: archivar/anular/versionar.
- Scope por `gym_id` en datos operativos.
- Fechas de negocio en zona `APP_TZ`.
- Datos de salud no van a logs/auditoría.


---

## 5. Funcionalidades explicadas

### 5.1 Auth y sesión (estado actual)

- Login por email + contraseña (`POST /api/auth/login`).
- Sesión server-side: token aleatorio en cookie `gym_session` (httpOnly, sameSite lax, secure según config, 12h) y hash sha256 persistido en `sessions`.
- Logout revoca la sesión (`POST /api/auth/logout`).
- `/api/auth/me` devuelve el usuario autenticado y datos del gimnasio (rol, gym, flags).
- Recuperación de contraseña por token de un uso (`/forgot-password` / `/reset-password`) y cambio de contraseña autenticado (`/api/auth/password`).
- Registro público de socio (`/api/auth/register`) crea la cuenta sin `gymSlug` ni contraseña de portal, con el perfil en `users`. Luego `GET /api/me/gyms` lista solo gimnasios con portal habilitado y acceso vigente y `POST /api/me/join-gym` (`{ gymId, portalPassword }`) vincula la cuenta al gimnasio elegido: reactiva una ficha existente por DNI/email sin duplicar socio, o la crea. El flujo de UI es `/register` → `/portal/elegir-gimnasio` (o `/portal` si ya tiene gimnasio).
- Baja de gimnasio (`POST /api/me/leave-gym`): permitida con cuota no anulada vigente (`starts_on <= hoy <= ends_on`) o si la ficha todavía no tiene rutinas ni cuotas registradas (así una unión accidental no deja la cuenta atrapada). Archiva `members`, desvincula `users.gym_id/member_id` y mantiene la sesión. Después el socio puede elegir otro gimnasio o eliminar su cuenta (`DELETE /api/me/account`, con contraseña actual y sin gimnasio), que borra el usuario y su auth en cascada pero conserva la ficha archivada y el historial. Auditoría: `member.joined_gym`, `member.left_gym`, `account.deleted`.
- Protección: rate limit compartido en PostgreSQL (login/register/reset) + lockout persistido por cuenta (`failed_attempts`/`locked_until`).
- Frontend: `AuthProvider` carga `/auth/me`, maneja `auth:unauthorized` y enruta por rol (`/`, `/portal`, `/general`, `/cambiar-contrasena`).
- **Documentos legales públicos:** rutas `/legal`, `/legal/gimnasios/terminos`, `/legal/gimnasios/privacidad`, `/legal/socios/terminos` y `/legal/socios/privacidad`, accesibles sin sesión. El contenido es estático en `src/client/content/legal/*.tsx` y los datos del titular se configuran en `src/client/content/legal/config.ts` (placeholders a completar antes de publicar). Hay enlaces según el tipo de usuario en login/registro/recuperación, `AppLayout`, `MemberLayout`, `GeneralLayout` y Ajustes.

#### 5.1.1 Verificación por email en navegador nuevo

Aplica solo a `admin` y `super_admin`. Los `member` entran con usuario/contraseña sin verificación.

**Objetivo:** la cuenta queda validada **en el navegador desde el que se pidió el login**, no en el navegador donde se abre el correo. Así, al otro día se entra desde ese mismo navegador sin volver a pedir correo; otro navegador/dispositivo sí debe verificar.

**Flujo**

1. `POST /api/auth/login` con credenciales válidas. Si no hay dispositivo confiable para ese usuario, responde `{ ok: true, verificationRequired: true }` y **no crea sesión**. Guarda en DB un challenge de un solo uso (hash sha256 del token, 15 min) y deja la cookie temporal `gym_login_pending` (hash del challenge) en el navegador que pidió el ingreso.
2. El correo incluye `${origenDeLaRequest}/verificar-ingreso?token=<token>`. El origen se toma de `x-forwarded-host`/`host` + `x-forwarded-proto`; `APP_URL` se usa solo como fallback. Esto evita que el link apunte a otro dominio (por ejemplo, un alias distinto de Vercel) y que la confirmación quede en el navegador equivocado.
3. Al abrir `/verificar-ingreso?token=...`, `VerifyLoginPage` confirma automáticamente con `POST /api/auth/login/verify` (único uso; vence en 15 min). **Esa página no crea sesión ni dispositivo confiable**: solo marca el challenge como usado y audita `auth.login_verified`. Puede abrirse desde Gmail u otro navegador.
4. El navegador original, que sigue en `LoginPage` con estado «Esperando confirmación…», hace polling de `GET /api/auth/login/pending` cada 2 s (hasta 15 min). Cuando el challenge está confirmado, `completePendingLogin()` crea la sesión y el dispositivo confiable, devuelve `verified: true`, setea `gym_session` + `gym_device`, borra `gym_login_pending` y redirige según el rol.
5. Cerrar sesión revoca `gym_session` pero **conserva `gym_device`**: los próximos logins en ese navegador entran directo.
6. **Recuperación en PWA/recarga:** `GET /api/auth/login/pending` responde `pending: true` si el navegador conserva la cookie sin confirmar. Al montar `LoginPage` (por ejemplo, cuando la PWA instalada se recarga al volver de la app de correo), si hay pending retoma el polling o completa la sesión si el challenge ya fue confirmado. Si `/verificar-ingreso` se abre en el mismo navegador/PWA donde se pidió el login, `VerifyLoginPage` reclama el pending y redirige; si se abre en otro, muestra el éxito y la sesión se completa en el original.

**Detalles operativos**

- Cookies: `gym_session` (12 h), `gym_device` (365 días) y `gym_login_pending` (15 min), todas `httpOnly`, `sameSite: 'lax'` y `secure` en producción.
- `findTrustedDevice()` solo respeta `revoked_at`; no descarta dispositivos por `expires_at`. La confianza se revoca con reseteo de contraseña y al suspender un gimnasio (incluidos dispositivos de `super_admin`).
- Si Brevo falla, el login no se bloquea: se audita `auth.login_verification_delivery_failed` y se continúa sin verificación.
- Si el correo no llega o se abre un link viejo, volver a ingresar para generar un challenge nuevo; el último correo es el válido.
- Implementación: `src/server/modules/auth/{service,controller,repository,routes,device-cookie}.ts`, `src/client/pages/{LoginPage,VerifyLoginPage}.tsx`, `src/server/infra/email.ts`.
- Migración: `supabase/migrations/20261216020000_admin_device_verification.sql` (embebida en el bundle vía `npm run migrations:generate`).

### 5.2 Panel (`/`)

`GET /api/dashboard` calcula, con la fecha de hoy en la zona horaria configurada:

- **Socios activos:** `status = active` **y** membresía `active` con `ends_on >= hoy`.
- **Vencen en 7 días:** mismas condiciones con `ends_on` entre hoy y hoy + 7.
- **Nuevos este mes:** altas desde el primer día del mes, excluyendo archivados.
- **Sin cuota activa:** socios `active` sin membresía vigente.
- **Distribución por plan**, **últimos 5 socios**, **últimas 5 rutinas** y lista de cuotas por vencer (max. 10).

El estado del socio **no cambia automáticamente** al vencer una cuota: el panel lo muestra como "sin cuota vigente" y avisa con un alert. El criterio es por fecha de fin, no por un job nocturno.

### 5.3 Socios (`/socios`, `/socios/nuevo`, `/socios/:id`, `/socios/:id/editar`)

- La búsqueda es por **nombre, apellido, DNI o teléfono** (`LIKE % término %`) y el servidor devuelve como máximo 300 filas ordenadas por apellido.
- El cliente aplica un **debounce de 300 ms** (`useDebounced`) y mantiene los datos anteriores durante la búsqueda (`keepPreviousData`).
- Filtros: todos / activos / inactivos / sin cuota. El último se calcula en el cliente comparando `membershipEndsOn` con la fecha actual.
- La ficha muestra: membresía actual y su estado, historial de cuotas, rutinas con acceso a ver/PDF, datos de contacto, contacto de emergencia, notas internas y salud.
- **Archivar** (`POST /api/members/:id/archive`) oculta al socio de la lista principal pero conserva todo su historial.

### 5.4 Salud

En el alta/edición (`MemberFormPage.tsx`) se registran:

- Condiciones declaradas (12 opciones: dolor de rodilla/hombro/lumbar, hipertensión, asma, diabetes, embarazo, enfermedad cardíaca, cirugía reciente, mareos, dolor de pecho, otra).
- Lesiones, medicamentos, notas de salud.
- Apto médico (booleano) y su fecha de vencimiento.
- Consentimiento informado: al marcarlo se guarda `consent_signed_at`; al desmarcarlo se limpia.

Estos datos condicionan directamente el generador de rutinas (ver 5.6) y se muestran en la ficha con badges de estado.

### 5.5 Planes y cuotas

- `GET /api/plans` lista los tres planes creados por el seed. `PATCH /api/plans/:id` cambia solo `price_cents` (entero, 0 a 100.000.000).
- `POST /api/members/:id/memberships` recibe `{ planId, startsOn, endsOn, notes }`; Zod exige formato `AAAA-MM-DD` y que `endsOn >= startsOn`.
- Dentro de una transacción: se marcan como `expired` las cuotas activas del socio y se inserta la nueva copiando el precio del plan.
- La UI de registro sugiere inicio = hoy y fin = hoy + 1 mes, y muestra el precio y los días de vigencia antes de confirmar.

### 5.6 Generador de rutinas (el corazón del dominio)

Implementado en `src/server/domain/routines/engine.ts`, con 59 ejercicios en `exercises.ts`. Es **determinístico**: misma entrada + misma semilla = mismo plan (hay un test que lo verifica).

```mermaid
flowchart LR
    A["Entrada: objetivo, nivel, días,<br/>duración, equipamiento, deporte,<br/>edad, condiciones, apto médico"] --> B["Bloqueo por señales de alarma"]
    B --> C["Split según frecuencia (3/4/5 días)"]
    C --> D["Filtro por equipamiento + nivel + contraindicaciones"]
    D --> E["Selección con PRNG mulberry32(seed)"]
    E --> F["Prescripción: series, reps, descanso, RPE"]
    F --> G["Extras: fútbol, acondicionamiento, calentamiento"]
    G --> H["Plan + warnings + rulesVersion + seed"]
```

Paso a paso:

1. **Bloqueo de seguridad.** Si hay `chest_pain`, `dizziness`, `heart_condition`, `recent_surgery` o `pregnancy`, se lanza `RoutineSafetyError` → HTTP 422 `ROUTINE_SAFETY`. No se genera nada.
2. **Semilla.** Si no se pasa `seed`, se elige una aleatoria; si se pasa, se usa `mulberry32(seed + índiceDelDía * 1000)` para barajar y elegir ejercicios de forma reproducible.
3. **Split.** 3 días = cuerpo completo ×3; 4 días = superior/inferior alternados; 5 días = empuje, tracción, piernas, superior, inferior.
4. **Filtros.** `isAvailable()` exige que todo el equipamiento del ejercicio esté disponible (siempre se cuenta `bodyweight`), que la dificultad sea ≤ nivel y que no tenga tags contraindicados por las condiciones declaradas (p. ej., dolor de rodilla bloquea `knee_flexion` e `impact`).
5. **Selección.** Se priorizan ejercicios con tags de fútbol o generales según el deporte, y con dificultad acorde al objetivo. Si no hay candidato para un patrón, se prueban patrones de reemplazo (`FALLBACK_PATTERNS`) y se registra una advertencia.
6. **Prescripción.** Fuerza = 4×3-6 con 150 s; hipertrofia = 4×6-10 con 120 s; grasa = 3×10-15 con 60 s; resistencia = 3×12-20 con 45 s; salud general = 3×8-12 con 90 s. Se ajusta por nivel, por ser accesorio y por temporada de fútbol (una serie menos en piernas si está `in_season`).
7. **Extras.** Calentamiento y vuelta a la calma según foco; para fútbol se suman 2 accesorios preventivos (nórdicos, aductores, Copenhagen, etc.); para objetivos de grasa/resistencia se agrega acondicionamiento en los primeros dos días.
8. **Advertencias.** Se generan avisos por: falta de apto médico, condiciones declaradas, solo peso corporal, 5 días con sesiones de 45 min, edad ≥ 65, hipertensión, temporada de fútbol, reemplazos y huecos sin ejercicio compatible. Siempre se incluye un `disclaimer` médico.
9. **Resultado.** `{ plan, warnings, rulesVersion: '1.0.0', seed }`.

**Ciclo de vida de una rutina**

| Acción | Endpoint | Qué pasa |
| --- | --- | --- |
| Previsualizar | `POST /api/members/:id/routines/preview` | Genera y devuelve el plan **sin guardar**. |
| Guardar | `POST /api/members/:id/routines` | Regenera con la semilla recibida, guarda `input`, `plan` y `warnings` como `source: 'auto'`, versión nueva. |
| Ver | `GET /api/routines/:id` | Devuelve la versión guardada. |
| Editar | `PATCH /api/routines/:id` | Crea una versión nueva con `source: 'manual'`, `seed: 0` y una advertencia extra: "Rutina editada manualmente…". La original queda intacta. |
| Regenerar | `POST /api/routines/:id/regenerate` | Crea una versión nueva con `seed + 1`, mismos datos de entrada, `source: 'auto'`. |

El asistente (`RoutineWizardPage.tsx`) tiene 3 pasos (objetivo/nivel/deporte/edad → frecuencia/duración/equipamiento → salud), precarga datos desde la ficha del socio y deshabilita "Generar" si hay señales de alarma o no hay equipamiento elegido.

### 5.7 Visualización y PDF

- `RoutinePlanView.tsx` es la misma vista usada en la previsualización y en la rutina guardada: resumen, tarjetas por día con calentamiento, bloques (principal / accesorios / cardio), vuelta a la calma, notas, progresión y aviso importante. Es responsive: tabla en pantallas grandes, tarjetas en el celular.
- `GET /api/routines/:id/pdf` genera el documento en el servidor con `@react-pdf/renderer` (`RoutineDocument.tsx`): A4 multipágina, encabezado con nombre del gimnasio, datos del socio, tablas de ejercicios, progresión, `disclaimer` y pie con "Página X de Y". El nombre del archivo se normaliza (sin acentos ni caracteres raros): `rutina-<apellido>-<nombre>-v<versión>.pdf`.

### 5.8 PWA y uso offline

- **Instalación:** manifest en `pwa/manifest.webmanifest` (`display: standalone`, `start_url: /`, `scope: /`) e íconos en `pwa/icons/`; Vite copia `pwa/` a `public/`. En producción se registra `/sw.js` (`src/client/lib/pwa.ts`), con aviso de actualización disponible (`PwaUpdatePrompt`).
- **Botón «Instalar app»:** en login y en Ajustes (todos los roles); se oculta solo si la app ya está instalada o corre en modo standalone. Si el navegador soporta el elemento nativo `<install>` (Chrome/Edge 158+), renderiza ese control del navegador para abrir la instalación directamente; si no, usa la Web Install API (`navigator.install()`) o captura `beforeinstallprompt` y abre el diálogo nativo; si ninguno está disponible, o si el usuario cancela, abre una guía paso a paso según la plataforma: iOS Safari («Compartir → Agregar a pantalla de inicio»), iOS con otro navegador (abrir en Safari), Android (menú ⋮ → Instalar app / Instalar y crear acceso directo / Añadir a pantalla de inicio), escritorio (ícono de instalación o menú) y navegadores embebidos o aperturas desde otra app Android (abrir en Chrome/Safari).
- **Service worker:** precachea shell (HTML, JS/CSS con hash, íconos) y nunca cachea `/api/**`; navegación red primero con fallback a `index.html`; assets con hash cache primero; limpia cachés viejas. `sw.js` y `manifest.webmanifest` se sirven con `Cache-Control: no-cache`.
- **Sesión offline (solo `member`):** snapshot mínimo de sesión en localStorage (sin token ni contraseña) y consultas permitidas en IndexedDB (`herrt-fit-offline`), con lista blanca (`me-profile`, `me-routines`, `me-routine`, `me-payment-info`, `me-events`, `me-training`) y TTL de 7 días. Admin y `super_admin` no se guardan offline.
- **Portal offline de solo lectura:** al entrar online a `/portal` se precargan perfil, rutinas y rutina actual. Sin conexión se muestra `OfflineBanner` con la última actualización y las páginas leen los datos guardados; las escrituras (registrar/quitar entrenamiento, inscribirse/cancelarse a eventos, editar perfil, baja/eliminación de cuenta, cambiar gimnasio o contraseña) quedan deshabilitadas con aviso.
- **Reconexión y seguridad:** al volver online se revalida `/auth/me`; si la sesión venció o fue revocada se cierra sesión y se borra snapshot, caché de TanStack Query e IndexedDB. Logout y 401 también limpian todo. En dispositivos compartidos el socio debe cerrar sesión al terminar.
- **Detalle y fases:** `docs/PLAN_PWA_OFFLINE.md`.

---

## 6. API HTTP (resumen)

> Esta sección quedó parcialmente desactualizada respecto del código actual. La referencia exacta son las rutas en `src/server/modules/*/routes.ts` y los esquemas en `src/shared/schemas.ts`.

Base: `/api`. Errores: `{ "error": { "code": "...", "message": "...", "details": {} } }`.
Códigos comunes: `UNAUTHORIZED`, `FORBIDDEN`, `CSRF`, `NOT_FOUND`, `VALIDATION_ERROR`, `CONFLICT`, `ROUTINE_SAFETY`, `RATE_LIMITED`, `INTERNAL_ERROR`.

**Grupos principales**
- `/api/auth/*`: login/logout/me/register/password reset/change-password, más `POST /login/verify` (confirmar el correo) y `GET /login/pending` (polling del navegador que pidió el login).
- `/api/me/*` (member): perfil, rutinas, entrenamiento, eventos, portal; elección de gimnasio (`GET /gyms`, `POST /join-gym`, `POST /leave-gym`) y eliminación de cuenta (`DELETE /account`).
- `/api/members/*` (admin): socios, cuotas, archivo, salud export/delete, merge/duplicados, quick-day-pass y `POST /:id/day-pass` (pase por día para socio existente, cobro automático, vence al día siguiente y sin rutina).
- `/api/routines/*`, `/api/members/:memberId/routines/*`, `/api/exercises`: rutinas/PDF.
- `/api/plans/*`, `/api/dashboard`, `/api/data/*`: planes, métricas, import/export.
- `/api/gym/*`: usuarios del gym, portal settings, branding, recordatorios y datos de transferencia (`GET/PUT /payment-info`, `GET /platform-payment-info`).
- `/api/gym/events/*` y `/api/me/events/*`: eventos e inscripciones.
- `/api/me/payment-info` (member): datos de transferencia del gimnasio del socio.
- `/api/general/*` (super_admin): gimnasios/admins/pagos de suscripción y datos de transferencia (`GET/PUT /payment-info`).
- `/api/webhooks/brevo` y `/api/cron/reminders`: integraciones protegidas por token.

Los datos de pago son **informativos**: se editan en `/general` (plataforma) y en el panel del gym (socios), y solo se muestran para transferir; no registran pagos ni cobran automáticamente.

**Orden de middlewares (resumen, ver `src/server/app.ts`):** `helmet` → JSON → pino → `/api/health` → `/api/webhooks` (token) → `/api/cron` (token) → `requireSameOrigin` → `/api/auth` → `requireAuth` → `requirePasswordChanged` → rutas por rol (`/api/me`, `/api/general`, `/api/gym`, admin) → 404 API → estáticos + fallback SPA → manejador de errores.

Para endpoints exactos, revisar `src/server/modules/*/routes.ts` (fuente de verdad).

---

## 7. Seguridad (estado actual)

| Mecanismo | Dónde | Qué evita / cómo |
| --- | --- | --- |
| Sesión opaca en DB | `modules/auth/service.ts`, `infra/db` | Cookie `gym_session` con token aleatorio; en DB se guarda hash sha256 con expiración/revocación. |
| Verificación por email + dispositivo confiable | `modules/auth/{service,repository,device-cookie}.ts`, `client/pages/VerifyLoginPage.tsx` | `admin`/`super_admin` confirman un challenge de un solo uso en navegador nuevo; la sesión y `gym_device` se entregan al navegador que pidió el login. `gym_device` sobrevive al logout y se revoca con reset de contraseña/suspensión. |
| Password hashing `scrypt` | `modules/auth/password.ts` | Contraseñas no se guardan en texto plano. |
| `timingSafeEqual` | auth/password | Comparaciones seguras para hashes/tokens. |
| Lockout por cuenta | auth service/repository | Bloqueo temporal por intentos fallidos (`failed_attempts`/`locked_until`). |
| Rate limit compartido | `infra/rate-limit-store.ts`, rutas auth y `/api/me/join-gym` | Contadores en PostgreSQL (sirve con múltiples instancias); también frena la fuerza bruta de la contraseña del portal. |
| RBAC por rol | `modules/auth/middleware.ts`, `app.ts` | `requireAuth`, `requireRole`, `requirePasswordChanged`; separación `super_admin` / `admin` / `member`. |
| Scope por gimnasio | `infra/db/tenant.ts` | `AsyncLocalStorage`/tenant; repos usan `getGymId()`/scope del request. |
| CSRF same-origin | `auth/middleware.ts` | Rechaza escrituras cross-site comparando `Origin` contra `Host`/`request.protocol` reales (no confía en `X-Forwarded-Host`). |
| Export CSV seguro | `domain/csv.ts` | Neutraliza con `'` textos que empiezan con `= + - @` para evitar inyección de fórmulas en planillas. |
| Helmet + CSP | `app.ts` | Cabeceras de seguridad; incluye `worker-src 'self'` y `manifest-src 'self'` para el service worker y el manifest PWA. |
| PWA / service worker | `pwa/`, `vite.config.ts`, `client/lib/pwa.ts`, `client/pwa/service-worker.js` | Precachea solo shell/assets, nunca `/api/**`; `sw.js` y manifest sin caché larga; datos offline solo para `member` con lista blanca, TTL de 7 días y limpieza en logout/401. |
| Zod + SQL parametrizado | `shared/schemas.ts`, repos | Validación de entrada y prevención de inyección SQL. |
| Auditoría | `modules/audit` | Registra acciones sensibles sin datos de salud ni secretos. |
| Webhook/cron protegidos | `webhooks`, `cron` | Bearer tokens (`BREVO_WEBHOOK_TOKEN`, `CRON_SECRET`). |

**Notas**
- Ya no es “usuario único sin roles”: hay RBAC y cuentas reales.
- Revisar CORS/CSRF al cambiar dominio (`APP_URL`) y `trust proxy` detrás de proxy real.
- Todas las tablas de aplicación (incluida `platform_settings` desde `20261222000000_platform_settings_rls.sql`) tienen RLS activado. Suite adversarial en `tests/security.test.ts`; documentación completa en `docs/SEGURIDAD.md` y detalle de auditoría en `docs/AUDITORIA_SEGURIDAD.md`.


---

## 8. Dependencias y razón de cada una

### 8.1 Dependencias de producción (`dependencies`)

| Dependencia | Uso principal | Por qué está |
| --- | --- | --- |
| `express` | API HTTP, rutas y estáticos | Servidor de la app. |
| `pg` | `src/server/infra/db/index.ts` | Driver PostgreSQL (pool, SQL parametrizado, transacciones). |
| `zod` | `shared/schemas.ts`, `config/env.ts` | Validación de env/body/query. |
| `dotenv` | `config/env.ts` | Carga `.env` en desarrollo. |
| `cookie` | auth | Parseo de cookie de sesión. |
| `helmet` | `app.ts` | Cabeceras de seguridad/CSP. |
| `express-rate-limit` | auth/webhooks | Base de rate limiting; el store compartido real está en PostgreSQL. |
| `pino` + `pino-http` | logging | Logs estructurados. |
| `@react-pdf/renderer` | PDF de rutinas | Render de PDF en servidor. |
| `date-fns` | fechas | Cálculos de fechas de negocio. |
| `react`, `react-dom`, `react-router-dom` | cliente | SPA y rutas. |
| `@tanstack/react-query` | cliente | Cache/fetch de API. |
| `react-hook-form`, `@hookform/resolvers` | formularios | Formularios y validación. |
| `lucide-react`, `sonner`, `clsx`, `tailwind-merge` | UI | Iconos, toasts y utilidades de estilos. |
| `@vercel/analytics` | cliente (integración Vercel) | Métricas de despliegue (si se habilita). |

> Módulos nativos Node usados: `crypto`, `fs`, `path`, `async_hooks`, etc. No van en `package.json`.


### 8.2 Dependencias de desarrollo (`devDependencies`)

| Dependencia | Versión en `package.json` | Para qué se usa |
| --- | --- | --- |
| `typescript` | ^7.0.2 | Chequeo estricto de tipos (`npm run typecheck`) con `noEmit`; no genera JS directamente. |
| `tsx` | ^4.23.15 | Ejecuta y observa archivos `.ts` sin compilar (`dev:server`, scripts de DB). |
| `tsup` | ^9.0.0 | Compila el servidor a ESM en `dist/server` y `dist/vercel`, marcando dependencias externas para no duplicarlas en el bundle. |
| `vite` | ^8.3.6 | Dev server del cliente en `:5173`, proxy `/api` y build a `public/`. |
| `@vitejs/plugin-react` | ^6.2.1 | Soporte JSX/TSX y Fast Refresh en Vite. |
| `tailwindcss` | ^4.3.4 | Framework de estilos; `client/index.css` arranca con `@import "tailwindcss"`. |
| `@tailwindcss/vite` | ^4.3.4 | Integración de Tailwind 4 con Vite (sin configurar PostCSS). |
| `vitest` | ^5.1.0 | Ejecución de tests unitarios y de API (entorno `node`). |
| `supertest` | ^7.3.1 | Peticiones HTTP contra la app Express en tests sin abrir un puerto real. |
| `concurrently` | ^10.0.6 | Corre `dev:server` y `dev:client` juntos; `-k` mata ambos al salir uno. |
| `pino-pretty` | ^13.2.0 | Logs legibles con colores solo en desarrollo (transport de pino). |
| `@types/node` | ^26.6.6 | Tipos de APIs nativas (`node:crypto`, `node:fs`, `process`, etc.). |
| `@types/react`, `@types/react-dom` | ^19.3.0 | Tipos de React y `react-dom` para los componentes del cliente y el PDF. |
| `@types/express` | ^5.0.6 | Tipos de Express 5: `Router`, `Request`, `Response`, `NextFunction`. |
| `@types/cookie` | ^0.6.0 | Tipos del parseo de cookies usado en la sesión. |
| `@types/supertest` | ^7.2.1 | Tipos de las peticiones de test. |

> Estas dependencias no llegan a la imagen final de Docker: el build corre `npm prune --omit=dev` después de compilar.

### 8.3 Herramientas externas (no son dependencias npm)

| Herramienta | Cuándo se usa |
| --- | --- |
| `openssl rand -hex 32` | Generar `SESSION_SECRET`. |
| `psql` / cliente PostgreSQL | Inspección y administración de DB. |
| Docker / Docker Compose | Build y ejecución del contenedor. |
| Vercel CLI (`vercel`) | Deploy. |

---

## 9. Variables de entorno

Se validan al arrancar en `src/server/config/env.ts` con Zod. Si falta algo obligatorio, el proceso falla al inicio.

| Variable | Obligatoria | Default | Para qué sirve |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Sí** | — | Conexión PostgreSQL. |
| `DATABASE_SSL` | No | auto | `true/false`; si no se define, localhost sin SSL y hosts remotos con SSL (Supabase-friendly). |
| `SESSION_SECRET` | **Sí** (>=32) | — | Secreto para sesión/cookies/tokens firmados. |
| `OWNER_EMAIL` | No | `admin@gimnasio.local` | Admin bootstrap del gimnasio por defecto. |
| `OWNER_PASSWORD_HASH` | Una de las dos | — | Hash `scrypt` recomendado para bootstrap/login owner. |
| `OWNER_PASSWORD` | Una de las dos | — | Password en texto plano (solo dev/simple setup). |
| `SUPER_ADMIN_EMAIL` + `SUPER_ADMIN_PASSWORD(_HASH)` | Opcional | — | Bootstrap de super_admin. |
| `APP_URL` | No | `http://localhost:5173` | Origen público (CSRF/links). Los links de verificación usan el host de la request y caen acá solo de fallback. |
| `COOKIE_SECURE` | No | `true` en prod | Fuerza cookie Secure. |
| `PORT` | No | `3000` | Puerto local/servidor. |
| `GYM_NAME`, `GYM_SLUG`, `GYM_PHONE`, `GYM_ADDRESS` | No | defaults | Datos iniciales del gimnasio bootstrap. |
| `APP_TZ` / `TZ` | No | `America/Argentina/Buenos_Aires` | Zona horaria de negocio. |
| `LOG_LEVEL` | No | `info` | Nivel de logs Pino. |
| `BREVO_API_KEY`, `EMAIL_FROM`, `BREVO_WEBHOOK_TOKEN` | **Sí en producción** | — | Email transaccional + webhook de rebotes. |
| `CRON_SECRET` | Recomendada en producción | — | Protege `/api/cron/reminders`. |
| `BACKUP_DIR`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_ALERT_*` | Para backups | — | Backup/restore/alertas. |

**No versionar secretos** (`.env`, `.env.local`, `.vercel/`). Usar `.env.example` como plantilla.


**Archivos de entorno en esta máquina:** `.env` (desarrollo local), `.env.local` (generado por Vercel CLI con el OIDC token) y `.vercel/.env.production.local` (variables de producción bajadas por Vercel CLI). Los tres están excluidos de git; **nunca los compartas ni los subas**.

---

## 10. Scripts de npm

| Comando | Qué hace internamente |
| --- | --- |
| `npm run dev` | `concurrently -k` lanza `dev:server` y `dev:client`. Si uno muere, mata el otro. |
| `npm run dev:server` | `tsx watch src/server/index.ts`: API con recarga automática en `:3000`. |
| `npm run dev:client` | `vite`: cliente en `:5173` con proxy `/api`. |
| `npm run migrations:generate` | Lee `migrations/*.sql` y escribe `src/server/infra/db/migrations.generated.ts`. Es `.mjs` para correr con Node puro. |
| `npm run prebuild` | Se ejecuta automáticamente antes de `build`; llama a `migrations:generate`. |
| `npm run build` | `vite build` (cliente a `public/`) + `tsup` (servidor a `dist/server` y `dist/vercel`). `public/` se vacía en cada build. |
| `npm start` | `node dist/server/index.js`: servidor compilado, API + estáticos en un solo puerto. |
| `npm run typecheck` | `tsc --noEmit` sobre `src`, `scripts`, `tests` y configs. |
| `npm run db:migrate` | Aplica migraciones pendientes y cierra la DB. |
| `npm run db:seed` | Migraciones + carga de planes/catálogo. |
| `npm run db:setup` | `db:migrate` && `db:seed`. Solo hace falta la primera vez. |
| `npm run db:backup` | Genera backup `pg_dump` comprimido y cifrado en `data/backups/` con retención (30 diarios + 12 mensuales) y alerta si falla. |
| `npm run db:restore-drill` | Descifra el último backup, lo restaura en una DB temporal y compara conteos de tablas críticas. |
| `npm run hash-password -- "clave"` | Imprime `OWNER_PASSWORD_HASH=scrypt$...` para pegar en `.env`. |
| `npm run email:test -- destino@ejemplo.com` | Envía un email de prueba por Brevo; falla con código 1 si el proveedor rechaza el envío. |
| `npm test` | `vitest run`: unitarios + API (una vez). |
| `npm run test:watch` | `vitest` en modo watch. |

**Detalle importante:** `npm run build` regenera un archivo versionado (`migrations.generated.ts`). Si cambiás un `.sql`, confirmá ese archivo regenerado en git para que Docker y Vercel compilen con el esquema nuevo.

---

## 11. Protocolos de ejecución

### 11.0 Requisitos comunes

```bash
node --version   # 22 o superior (en este proyecto se usó Node 26; Docker usa node:24-alpine)
npm --version
```

### 11.1 Desarrollo local (recomendado para trabajar)

```bash
# 1) Dependencias
npm install

# 2) Configuración
cp .env.example .env
openssl rand -hex 32          # pegar el valor en SESSION_SECRET
npm run hash-password -- "mi-contraseña"   # opcional: pegar OWNER_PASSWORD_HASH y borrar OWNER_PASSWORD

# 3) Base, planes y catálogo (una vez)
npm run db:setup

# 4) Arrancar todo
npm run dev
```

- Cliente: <http://localhost:5173>
- API: <http://localhost:3000/api/health>
- Vite redirige `/api` al puerto 3000; el navegador solo habla con `:5173`, con lo que no hay problemas de CORS.
- Verificación rápida: abrir el cliente → login → panel con datos → "Nuevo socio" → registrar cuota → generar rutina → descargar PDF.
- Si querés correr solo una parte: `npm run dev:server` o `npm run dev:client`.
- Si el puerto está ocupado: cambiá `PORT` en `.env` y el `target` del proxy en `vite.config.ts`, o liberá el puerto (ver [sección 12](#12-cómo-detenerlo-en-cada-entorno)).
- Para validar sin levantar nada: `npm run typecheck` y `npm test`.

### 11.2 Producción "local" sin Docker (build + start)

Útil para probar exactamente los artefactos que se despliegan.

```bash
npm run build
APP_URL=http://localhost:3000 COOKIE_SECURE=false NODE_ENV=production PORT=3000 npm start
```

- `npm start` sirve **API y cliente** desde el mismo puerto (`public/` + fallback SPA).
- `COOKIE_SECURE=false` es necesario si accedés por HTTP; si hay HTTPS delante, omitilo.
- `APP_URL` debe ser el origen que usa el navegador para no recibir 403 CSRF en escrituras.
- La base es PostgreSQL (`DATABASE_URL`). El arranque aplica migraciones y seed automáticamente.
- Verificación: `curl http://localhost:3000/api/health` y abrir <http://localhost:3000>.

### 11.3 Contenedor Docker

#### Desarrollo local (3 contenedores: frontend + backend + db)

Para desarrollo local hay un stack separado en `docker-compose.dev.yml` (PostgreSQL + API + cliente Vite), con redes dedicadas (`gimnasio-dev-backend` y `gimnasio-dev-frontend`). Requiere Docker Compose v2 y `.env` con `SESSION_SECRET` y `OWNER_PASSWORD` (o `OWNER_PASSWORD_HASH`).

```bash
cp .env.example .env   # si falta
./scripts/dev-docker.sh
```

Equivalente manual:

```bash
docker compose -f docker-compose.dev.yml up --build
```

- Frontend: <http://localhost:5173> (Vite; proxy `/api` -> `http://backend:3000` dentro de la red Docker)
- API: <http://localhost:3000/api/health>
- DB: `localhost:5432` (Postgres 17, usuario/clave/base `gimnasio`, volumen `postgres_data`)

El compose fuerza `DATABASE_URL`, `DATABASE_SSL=false`, `APP_URL` y `COOKIE_SECURE=false` para la red interna; el resto se toma de `.env`. Los cambios de código se reflejan por bind mount (`tsx watch` / Vite).

Comandos útiles:

```bash
./scripts/dev-docker.sh up -d    # segundo plano
./scripts/dev-docker.sh logs -f  # logs
./scripts/dev-docker.sh down     # detener (conserva volúmenes)
./scripts/dev-docker.sh down -v  # detener y borrar volúmenes (borra la DB)
```

Puertos opcionales: `FRONTEND_PORT`, `BACKEND_PORT`, `DB_PORT`.

#### Imagen de producción (contenedor único)

El `Dockerfile` es multi-stage:

1. **`deps`** (`node:24-alpine`): `npm ci` con `package-lock.json` para versiones reproducibles.
2. **`build`**: copia el código, `npm run build` y `npm prune --omit=dev` (sale el cliente y el servidor, sin dependencias de desarrollo).
3. **`runner`**: imagen final con `NODE_ENV=production`, `PORT=3000`, `APP_URL=http://localhost:3000`, usuario `node` (no root), `EXPOSE 3000`, `HEALTHCHECK` a `/api/health` y `CMD ["node", "dist/server/index.js"]`.

La app usa PostgreSQL (`DATABASE_URL`), no SQLite.

**Construir y levantar**

```bash
npm run hash-password -- "mi-contraseña"   # para generar el hash

docker build -t gimnasio-mvp .

docker run -d --name gimnasio \
  -p 3000:3000 \
  -e DATABASE_URL="postgres://usuario:clave@host:5432/gimnasio" \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e OWNER_PASSWORD_HASH='scrypt$...' \
  -e APP_URL="http://localhost:3000" \
  -e COOKIE_SECURE=false \
  gimnasio-mvp
```

Abrir <http://localhost:3000>.

- **`COOKIE_SECURE=false`:** solo para HTTP local. Si publicás con HTTPS, quitá la variable (en producción el default es `true`).
- **`APP_URL`:** si accedés desde otro dominio/IP, configurá el origen real.
- Al iniciar, el contenedor aplica migraciones y seed automáticamente.

**Comprobaciones**

```bash
docker logs -f gimnasio
docker inspect --format '{{.State.Health.Status}}' gimnasio   # "healthy"
curl http://localhost:3000/api/health
```

**`compose.yaml` (producción simple, contenedor único)**

El repo incluye `compose.yaml` para levantar la imagen única. Requiere un `DATABASE_URL` accesible desde el contenedor (definilo en `.env` o como variable de entorno).

```bash
docker compose up -d --build
docker compose logs -f
```

> `env_file: .env` requiere que `.env` tenga `SESSION_SECRET` y una credencial. Recordá que `.dockerignore` excluye `.env` del contexto de build: se pasa como variables en runtime, no se hornea en la imagen.

**Actualizar la imagen:** `docker build -t gimnasio-mvp .` → `docker stop gimnasio && docker rm gimnasio` → el mismo `docker run`.

### 11.4 Producción en Vercel (serverless + PostgreSQL)

Vercel ejecuta la app como función serverless (entrypoint `server.js` -> bundle `dist/vercel/index.js`). El filesystem es efímero: la base debe ser **PostgreSQL externo** accesible por `DATABASE_URL` (Supabase u otro).

**Variables mínimas en Vercel**
- `DATABASE_URL` (y `DATABASE_SSL` si hace falta)
- `SESSION_SECRET`
- `OWNER_PASSWORD_HASH` u `OWNER_PASSWORD` (bootstrap)
- `APP_URL` = URL pública
- En producción: `BREVO_API_KEY`, `EMAIL_FROM`, `BREVO_WEBHOOK_TOKEN`
- Recomendado: `CRON_SECRET`, `SUPER_ADMIN_*`, `APP_TZ`

**Build/deploy**
- `vercel.json` define framework Express, `buildCommand: npm run build`, includeFiles (`node_modules/pg/**`, `node_modules/pdfkit/**`, `public/**`) y cron `/api/cron/reminders`.
- `npm run build` genera cliente en `public/` y bundles en `dist/`; las migraciones van embebidas (`prebuild`).
- `src/vercel.ts` corre migraciones y seed en cold start y exporta la app.

**Notas**
- No uses SQLite/libSQL en Vercel (ya no soportado por el código actual).
- `TZ` de Vercel puede venir como `:UTC`; usar `APP_TZ`.
- Para control total/DB local, preferir VPS/Docker (Fase 6).


### 11.5 Tests

```bash
npm test          # unitarios + API, una vez
npm run test:watch
npm run typecheck
```

Los tests unitarios corren siempre. Los tests de API usan PostgreSQL de prueba (`TEST_DATABASE_URL` / `npm run test:api`); si no hay DB de prueba, se saltean. `tests/setup.ts` fuerza secretos/entorno de test y desactiva envíos reales de email.

---

## 12. Cómo detenerlo en cada entorno

| Entorno | Comando / acción | Detalles |
| --- | --- | --- |
| **Desarrollo (`npm run dev`)** | `Ctrl+C` en la terminal | `concurrently -k` envía la señal a **ambos** hijos (Vite y tsx). Si queda algo colgado, un segundo `Ctrl+C` o `pkill -f 'tsx watch|vite'`. |
| **Solo servidor / solo cliente** | `Ctrl+C` | Igual que arriba para `dev:server` o `dev:client`. |
| **Producción local (`npm start`)** | `Ctrl+C` | `server/index.ts` captura `SIGINT`, cierra el servidor y la DB antes de salir (máximo 5 s). `SIGTERM` hace lo mismo. |
| **Docker (`docker run`)** | `docker stop gimnasio` | Envía `SIGTERM`: el proceso cierra servidor y DB limpiamente. Luego `docker rm gimnasio` si no lo vas a reutilizar. `docker start gimnasio` lo vuelve a levantar con el mismo volumen. |
| **Docker (fuerza)** | `docker kill gimnasio` | Solo si `stop` no responde; es un `SIGKILL`, sin cierre graceful. |
| **Docker Compose** | `docker compose down` | Detiene y elimina contenedores y red. **Agregá `-v` solo si querés borrar el volumen `gimnasio-data`** (esto destruye la base). |
| **Vercel** | No hay proceso que detener | En serverless no existe un "Ctrl+C". Para dejar de servir: quitá el dominio en *Settings → Domains*, borrá el deployment (`vercel remove <url> --yes`) o eliminá el proyecto en el dashboard. La base PostgreSQL externa no se borra por quitar el deploy de Vercel. |
| **Tests** | No hace falta | `vitest run` termina solo al finalizar. En modo watch, `Ctrl+C` o `q`. |

**Liberar un puerto ocupado**

```bash
ss -ltnp | grep ':3000'         # o: lsof -i :3000
kill <PID>                      # SIGTERM; si no responde: kill -9 <PID>
```

**Verificar que todo paró**

```bash
curl http://localhost:3000/api/health   # debe fallar si se detuvo
docker ps                               # no debe aparecer el contenedor
```

---

## 13. Mantenimiento, backups y problemas frecuentes

### Backups (PostgreSQL)

- **Estado verificado el 12/12/2026:** `npm run db:backup` generó un dump cifrado real contra PostgreSQL local y `npm run db:restore-drill` lo restauró en una base temporal: **11 tablas críticas comparadas, 0 diferencias**. El mecanismo de backup/restore funciona; lo que falta es la operación en VPS (automatización y copia externa).
- **Script diario (`npm run db:backup`):** implementado en `scripts/backup-db.ts` + `src/server/infra/backup.ts`. Ejecuta `pg_dump --schema=public` (nativo o vía `postgres:17-alpine` en Docker si no hay `pg_dump` en el host), comprime con gzip, cifra con `AES-256-GCM` (`BACKUP_ENCRYPTION_KEY`) y guarda con permisos `0600` en `data/backups/daily/` y `data/backups/monthly/` (carpeta `data/` excluida de git).
- **Retención:** conserva los últimos **30** backups diarios y **12** mensuales (se copia el día `01` de cada mes o si aún no hay copia del mes).
- **Alertas ante fallo:** si el backup falla, `notifyBackupFailure` envía un email vía Brevo (`BACKUP_ALERT_EMAIL` o `OWNER_EMAIL`) y/o un POST JSON a `BACKUP_ALERT_WEBHOOK_URL`.
- **Automatización local (Linux con systemd):** cargá `BACKUP_ENCRYPTION_KEY` (mínimo 16 caracteres) en `.env` y ejecutá `chmod +x scripts/install-backup-timer.sh && ./scripts/install-backup-timer.sh` (corre a las 03:00 con `Persistent=true`). En un VPS podés usar `cron`: `0 3 * * * cd /ruta/app && npm run db:backup >> /var/log/gym-backup.log 2>&1`.
- **Restore drill (`npm run db:restore-drill`):** descifra el último dump en una base temporal sobre `RESTORE_TARGET_DATABASE_URL` (o `TEST_DATABASE_URL`), verifica conteos de las 11 tablas críticas contra `DATABASE_URL` y borra la base temporal.
- **Pendiente para operar en VPS:** cargar `BACKUP_ENCRYPTION_KEY` en el entorno, activar el timer/cron, configurar una alerta real y copiar los backups fuera del servidor (Storage Box/S3). Hoy los archivos quedan solo en `data/backups/`: si se pierde el VPS, se pierden también.
- Los datos de salud son sensibles: guardá `BACKUP_ENCRYPTION_KEY` fuera del repositorio y nunca subas `data/backups/` a git ni canales públicos.

### Email transaccional (Brevo)

La recuperación de contraseña usa la API HTTP de Brevo desde `src/server/infra/email.ts`. En `NODE_ENV=production` la app **no arranca** si faltan `BREVO_API_KEY`, `EMAIL_FROM` o `BREVO_WEBHOOK_TOKEN`.

**Estado verificado el 11/12/2026:** el envío funciona **sin dominio propio**. Brevo entregó el smoke test y un enlace de reseteo usando su dominio compartido (`*.brevosend.com`); el correo de prueba se abrió y el enlace se usó. Autenticar un dominio propio (SPF/DKIM/DMARC) sigue pendiente, pero es una mejora de entregabilidad y branding, no un bloqueante para usar el flujo.

**Puesta en marcha**

1. **Verificar el dominio** en Brevo → *Senders, Domains & IPs* → *Domains*. Cargar los registros DNS que indica Brevo (SPF, DKIM y, si corresponde, DMARC) y esperar la verificación.
2. **Crear el remitente** `no-reply@tudominio.com` y configurarlo en `EMAIL_FROM` (opcionalmente `EMAIL_FROM_NAME`).
3. **Crear una API key** con permiso de email transaccional y guardarla en `BREVO_API_KEY`. No la subas al repositorio.
4. **Configurar el webhook de rebotes**: URL `https://<APP_URL>/api/webhooks/brevo`, autenticación *Bearer token* con el valor de `BREVO_WEBHOOK_TOKEN`, y eventos `hard_bounce`, `invalid_email`, `blocked`, `spam` y `error`. El endpoint se monta antes de CSRF y de `requireAuth` porque Brevo no envía `Origin` ni sesión.
5. **Probar el envío** con el proveedor real:
   ```bash
   npm run email:test -- tu@correo.com
   ```
   El comando falla con código 1 si Brevo rechaza el envío; si funciona imprime el `messageId`.
6. **Probar la recuperación**: desde `/recuperar-contrasena`, pedir el enlace, confirmar que llega y que se puede usar una sola vez. El segundo pedido dentro de 60 s no reenvía el correo (cooldown por cuenta).

**Rebotes y entregas fallidas**

- Los eventos de fallo se registran en `audit_logs` con `action = 'email.delivery_failed'` y `metadata = { event, reason }`. No se guarda el email ni el contenido del mensaje en los logs.
- El detalle de cada envío sigue disponible en el panel de Brevo (*Transactional → Logs*).
- Si un socio no recibe el correo, revisar en este orden: variable de entorno configurada, remitente verificado, carpeta de spam, rebote en auditoría y logs de Brevo.

**Vercel:** cargar las tres variables en *Project Settings → Environment Variables* y redeployar. Los previews heredan las variables del entorno configurado.

### Cambiar la contraseña del dueño

```bash
npm run hash-password -- "nueva-clave"
# pegar OWNER_PASSWORD_HASH en .env (o en las variables de Vercel/Docker)
# borrar OWNER_PASSWORD y reiniciar
```

Al cambiar la credencial se invalidan todas las sesiones abiertas.

### Problemas comunes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `Configuración inválida (.env)` al arrancar | Falta `SESSION_SECRET`, tiene menos de 32 caracteres o falta alguna credencial | Completar `.env` con `openssl rand -hex 32` y `OWNER_PASSWORD`/`OWNER_PASSWORD_HASH`. |
| `Configuración inválida (.env)` solo en producción, con `BREVO_*` | Faltan variables de email obligatorias | Configurar `BREVO_API_KEY`, `EMAIL_FROM` y `BREVO_WEBHOOK_TOKEN`; ver «Email transaccional (Brevo)». |
| No llega el email de recuperación | Proveedor, remitente o dominio mal configurado, o rebote | Revisar variables de Brevo, ejecutar `npm run email:test`, mirar spam y `audit_logs` (`email.delivery_failed`). |
| Falla deploy en Vercel por DB | `DATABASE_URL` faltante/incorrecta | Configurar PostgreSQL externo y `DATABASE_URL` (y SSL si aplica). |
| Login correcto pero las API responden 401 | Cookie `Secure` sobre HTTP | `COOKIE_SECURE=false` en Docker local o en `npm start` sin HTTPS. |
| Escrituras con 403 `CSRF` | `Origin` cross-site o no coincidente con el host/origen permitido | Ajustar `APP_URL` al origen público real; si accedés por otro host válido, el servidor ahora también acepta same-origin real. |
| Pantalla en blanco o rutas `/socios/3` dan 404 al recargar | Falta fallback SPA o assets viejos desfasados | En local/NPM se sirve desde `express.static` + `index.html` (fallback SPA con `Cache-Control: no-store`); en Vercel revisar `rewrites` y que `public/**` esté incluido. Si queda en blanco por un error de render, la UI muestra un fallback con opción de recargar/volver al inicio. |
| `no such table: members` | La base es nueva y no se aplicaron migraciones | `npm run db:migrate` (o `db:setup`) y reiniciar. |
| `EADDRINUSE :3000` | Otro proceso ocupa el puerto | Cambiar `PORT` o matar el proceso según [sección 12](#12-cómo-detenerlo-en-cada-entorno). |
| El PDF falla solo en Vercel | Faltan archivos en el bundle de la función | Verificar `includeFiles` en `vercel.json` y que `npm run build` haya terminado bien. |
| Fechas de cuota desfasadas | Zona horaria del runtime | Definir `APP_TZ=America/Argentina/Buenos_Aires` (tiene prioridad sobre `TZ`). |
| "No se encontraron ejercicios compatibles" en una rutina | Equipamiento muy limitado o muchas contraindicaciones | Abrir el wizard, marcar más equipamiento o revisar las condiciones declaradas. |

---

### Resumen de un vistazo

| Querés… | Comando |
| --- | --- |
| Desarrollar | `npm run dev` → <http://localhost:5173> |
| Probar el build final en local | `npm run build && npm start` → <http://localhost:3000> |
| Correr en contenedor | `docker build -t gimnasio-mvp . && docker run …` → <http://localhost:3000> |
| Publicar | `vercel --prod` (con PostgreSQL configurado) |
| Verificar salud | `curl http://localhost:3000/api/health` |
| Detener | `Ctrl+C`, `docker stop`, o borrar el deployment en Vercel |
| Tests y tipos | `npm test` y `npm run typecheck` |
