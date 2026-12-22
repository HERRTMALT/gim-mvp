# Gimnasio MVP

Sistema de gestión para gimnasios. Incluye panel de administración por gimnasio, panel general de plataforma, portal de socios, rutinas versionadas con PDF, cuotas, eventos e importación/exportación de datos.

## Estado actual

- **Multi-gimnasio y multi-usuario.**
- Roles:
  - `super_admin`: panel `/general` (gestiona gimnasios, admins y pagos de suscripción).
  - `admin`: opera su gimnasio (socios, cuotas, rutinas, eventos, cuentas, datos, ajustes).
  - `member`: portal del socio (rutina, cuota, entrenamiento, eventos, perfil).
- **Auth:** email + contraseña, sesión en cookie `gym_session` (token opaco hasheado en PostgreSQL), bloqueo por intentos, recuperación y cambio de contraseña.
- **Base de datos:** PostgreSQL (`DATABASE_URL`) con SQL crudo parametrizado (`pg`).
- **Despliegue:** puede correr localmente, en Docker o en Vercel (requiere PostgreSQL accesible).

> El producto sigue en evolución. Para estado real y próximos pasos ver `docs/MIGRACION_FASES.md` y `docs/PENDIENTES_LANZAMIENTO_MVP.md`.

## Funcionalidad principal

- **Panel admin:** métricas, socios activos, cuotas por vencer, distribución por plan, actividad reciente.
- **Socios:** alta/edición/búsqueda/archivo, ficha de salud (consentimiento versionado), historial de cuotas y rutinas.
- **Cuotas:** registro con precio histórico, anulación con motivo/auditoría, pase por día (cobro automático al precio del plan, vence al día siguiente y sin rutina).
- **Rutinas:** generador determinístico, previsualización, guardado versionado, edición manual, regeneración y PDF.
- **Portal socio:** cuenta independiente del gimnasio (registro sin slug; elige gimnasio con la contraseña de su portal), rutina actual/historial, cuota, registro de entrenamiento semanal/mensual, eventos; baja con cuota vigente y eliminación de cuenta.
- **Eventos:** ABM admin, publicación/cierre/archivo, inscripción/cancelación de socios con reglas de ventana/cupo.
- **Cuentas:** admin gestiona cuentas de socios (deshabilitar/reactivar, forzar cambio, reset de contraseña).
- **Datos:** importación CSV/TSV de socios (vista previa) y exportación CSV/JSON (socios/cuotas/rutinas/eventos).
- **Plataforma:** ABM de gimnasios, suspensión/reactivación, pagos de suscripción, métricas agregadas.
- **Operación:** auditoría, rate limit compartido en PostgreSQL, backups cifrados de PostgreSQL, recordatorios por cron/email (Brevo).
- **Legal:** centro público `/legal` con términos de uso y políticas de privacidad separados para gimnasios y socios; enlaces en login, registro, paneles y ajustes. Los datos del titular se completan en `src/client/content/legal/config.ts`.

## Stack

- **Servidor:** Node.js >= 22, TypeScript, Express 5, Zod, `pg`, Pino, Helmet.
- **Cliente:** React 19, Vite 8, Tailwind CSS 4, React Router 7, TanStack Query, React Hook Form, Sonner.
- **PDF:** `@react-pdf/renderer`.
- **DB:** PostgreSQL.

## Requisitos

- Node.js **22+** (probado con Node 24/26).
- npm.
- PostgreSQL (local, Docker, Supabase u otro proveedor).

## Arranque local (sin Docker)

```bash
npm install
cp .env.example .env
# editar .env (mínimo: DATABASE_URL, SESSION_SECRET, OWNER_PASSWORD o OWNER_PASSWORD_HASH)
npm run db:setup
npm run dev
```

- Cliente: http://localhost:5173
- API/health: http://localhost:3000/api/health

`npm run db:setup` aplica migraciones y seed. El servidor también aplica migraciones/seed al iniciar (idempotente).

## Desarrollo local con Docker (frontend + backend + db)

Levanta PostgreSQL + API + Vite (3 contenedores). Requiere Docker Compose v2 y `.env` con `SESSION_SECRET` y `OWNER_PASSWORD`/`OWNER_PASSWORD_HASH`.

```bash
cp .env.example .env
./scripts/dev-docker.sh
```

- Frontend: http://localhost:5173
- API/health: http://localhost:3000/api/health
- PostgreSQL: localhost:5432 (usuario/clave/base: `gimnasio`)

Comandos útiles:

```bash
./scripts/dev-docker.sh up -d
./scripts/dev-docker.sh logs
./scripts/dev-docker.sh down      # conserva datos
./scripts/dev-docker.sh down -v   # borra volúmenes/DB
```

## Contenedor único (producción / demo)

`Dockerfile` + `compose.yaml` levantan la app compilada (API + cliente en el mismo puerto). La DB debe ser PostgreSQL accesible por `DATABASE_URL`.

```bash
docker build -t gimnasio-mvp .
docker run -d --name gimnasio -p 3000:3000 \
  -e DATABASE_URL="postgres://usuario:clave@host:5432/gimnasio" \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e OWNER_PASSWORD_HASH='scrypt$...' \
  -e APP_URL="http://localhost:3000" \
  -e COOKIE_SECURE=false \
  gimnasio-mvp
```

`COOKIE_SECURE=false` solo para HTTP local. Detrás de HTTPS, dejalo en `true` (default en producción).

## Variables de entorno (resumen)

Plantilla completa: `.env.example`. Variables clave:

| Variable | Obligatoria | Notas |
| --- | --- | --- |
| `DATABASE_URL` | Sí | PostgreSQL. |
| `SESSION_SECRET` | Sí | >= 32 chars. |
| `OWNER_PASSWORD_HASH` o `OWNER_PASSWORD` | Sí (una) | Credencial inicial/owner bootstrap. Recomendado hash. |
| `OWNER_EMAIL` | No | Email del admin bootstrap del gym por defecto. |
| `SUPER_ADMIN_EMAIL` + password/hash | No | Crea/asegura super_admin inicial. |
| `APP_URL` | Recomendada | Origen público para CSRF/cookies/links. |
| `COOKIE_SECURE` | No | Default `true` en producción. |
| `BREVO_API_KEY`, `EMAIL_FROM`, `BREVO_WEBHOOK_TOKEN` | Sí en producción | Email transaccional y webhook de rebotes. |
| `CRON_SECRET` | Recomendada en producción | Protege `/api/cron/reminders`. |
| `BACKUP_*` | Para backups | Ver guía de operación. |

No subas `.env` ni valores de secretos.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + cliente en desarrollo. |
| `npm run build` | Compila cliente (`public/`) y servidor (`dist/`). |
| `npm start` | Sirve build de producción. |
| `npm run typecheck` | TypeScript sin emitir. |
| `npm test` | Tests (unitarios; API se saltea sin `TEST_DATABASE_URL`). |
| `npm run test:api` | Tests incluyendo API contra PostgreSQL de prueba (`.env.test.local`). |
| `npm run db:migrate` | Aplica migraciones. |
| `npm run db:seed` | Carga datos base. |
| `npm run db:setup` | Migraciones + seed. |
| `npm run db:backup` | Backup cifrado de PostgreSQL. |
| `npm run db:restore-drill` | Prueba de restore y comparación de conteos. |
| `npm run hash-password -- "clave"` | Genera hash `scrypt`. |
| `npm run email:test -- mail@dominio.com` | Prueba envío Brevo. |

## Tests y verificación

```bash
npm run typecheck
npm test
# API completa (requiere PostgreSQL de prueba)
npm run test:api
```

Antes de cerrar cambios de código: `npm run typecheck` y `npm test`. Si hubo cambios SQL, también `npm run build` y `npm run migrations:generate` (el build ya lo ejecuta en prebuild) y revisar el diff del archivo generado.

## Documentación

- `docs/MIGRACION_FASES.md` — estado real de migración y deuda (leer primero).
- `docs/PENDIENTES_LANZAMIENTO_MVP.md` — pendientes priorizados y criterio de terminado.
- `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md` — operación/arquitectura.
- `docs/DOCUMENTACION_TECNICA.md` — diseño objetivo histórico (no es estado actual literal).
- `docs/IMPORTACION_DATOS.md` — formato de importación/exportación.
- `docs/POLITICA_DATOS_SALUD.md` — tratamiento de datos de salud (resumen público en `/legal/socios/privacidad` y `/legal/gimnasios/privacidad`).
- `docs/MOTOR_DE_RUTINAS.md` — funcionamiento detallado del generador de rutinas, catálogo y versionado.
- `docs/SEGURIDAD.md` — documentación completa de seguridad.

## Próximos pasos recomendados

1. **Confirmar CI verde en GitHub** (workflow existe en `.github/workflows/ci.yml`): typecheck + tests + test API + build.
2. **Cerrar operación de backups en VPS** (B3): `BACKUP_ENCRYPTION_KEY`, timer/cron, copia offsite y alerta real.
3. **Autenticar dominio propio en Brevo** (B2): SPF/DKIM/DMARC y remitente propio.
4. **Definir/ejecutar Fase 6** si se migra a VPS: PostgreSQL+NGINX+TLS, runbook, smoke tests.
5. **Producto/operación comercial:** onboarding autoservicio (B7), cobro/suspensión automatizada más robusta (B6), políticas y soporte diario (I16/I17/I18).

Detalle y criterios en `docs/PENDIENTES_LANZAMIENTO_MVP.md`.
