# Contexto del proyecto — gimnasio-mvp

Sistema de gestión para gimnasios: panel admin, portal de socios, rutinas versionadas/PDF, cuotas, eventos e importación/exportación. Node >= 22, Express 5, React 19, TypeScript estricto, **PostgreSQL** (`pg`, SQL crudo parametrizado).

## Estado actual (fuente de verdad)

- **Código actual:** multi-usuario y multi-gimnasio. Roles: `super_admin` (plataforma `/general`), `admin` (gimnasio) y `member` (portal del socio). Auth por email+contraseña con sesión en cookie `gym_session` (token opaco hasheado en DB).
- **DB:** PostgreSQL vía `DATABASE_URL` (local/Supabase/VPS). No hay SQLite/libSQL/Turso en el código actual.
- **Migraciones:** SQL en `supabase/migrations/*.sql`; el build embebe en `src/server/infra/db/migrations.generated.ts` (generado, no editar).
- **Documentos:**
  - `docs/MIGRACION_FASES.md`: estado real de la migración y deuda (empezar por acá).
  - `docs/PENDIENTES_LANZAMIENTO_MVP.md`: pendientes de lanzamiento y orden recomendado.
  - `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`: guía operativa/arquitectura (actualizarla junto con cambios de comportamiento).
  - `docs/DOCUMENTACION_TECNICA.md`: diseño objetivo histórico; puede contener secciones viejas (SQLite/Drizzle/gimnasio único). No implementarla literal sin contrastar con el código.
- Si un requerimiento choca con estos docs o con el código, aclaralo antes de escribir código.

## Reglas que no se negocian

- El historial nunca se destruye: archivar socios (no borrar), toda edición/regeneración de rutina crea una versión nueva (`UNIQUE(member_id, version)`), cada cuota guarda su `price_cents` histórico.
- Arquitectura: `src/shared` = contratos Zod compartidos; `src/server/domain` = lógica pura (sin DB ni Express); `src/server/infra` = DB y PDF; `src/server/modules/<nombre>` = `routes → controller → service → repository` (la ruta define wiring/middlewares; el controller maneja HTTP/req-res; el service aplica reglas; el repository habla con SQL).
- Validá toda entrada con Zod y usá SQL parametrizado. Los datos de salud son sensibles: no los loguees ni los expongas en respuestas de auditoría.
- No edites artefactos generados: `src/server/infra/db/migrations.generated.ts` (se regenera con `npm run migrations:generate`), `public/`, `dist/`, `data/gym.sqlite*`, `package-lock.json`.
- No escribas secretos en el código ni los compartas. `.env`, `.env.local` y `.vercel/` están fuera de git; si necesitás revisar variables, leé solo las claves, nunca los valores. `.env.example` es la plantilla.

## Comandos y verificación

Desde la raíz: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run db:setup`.

Antes de terminar un cambio de código: `npm run typecheck` y `npm test` (la skill `verificacion-gimnasio` tiene el checklist). Si tocás SQL, también `npm run build` y confirmá en git el archivo de migraciones regenerado.

Los detalles de ejecución, Docker, Vercel y resolución de problemas están en la skill `operacion-entornos`.

## Skills disponibles

| Skill | Cuándo usarla |
| --- | --- |
| `contexto-gimnasio` | Antes de explorar: qué doc leer y si es MVP o migración. |
| `verificacion-gimnasio` | Al cerrar un cambio: tipos, tests, build y generados. |
| `motor-rutinas` | Cambios en el generador determinístico o en el versionado de rutinas. |
| `operacion-entornos` | Arrancar, detener o diagnosticar dev/Docker/Vercel. |
| `migracion-producto-final` | Solo si se pide planificar o ejecutar el producto final. |
| `caveman` | Respuestas ultra breves, sin perder datos técnicos ni código. |
| `ponytail` | Cambios mínimos: evitar sobreingeniería y código que nadie pidió. |

`caveman` y `ponytail` se instalaron con la CLI `skills` en `.agents/skills/` y se versionan con `skills-lock.json`. Para restaurarlas en otra máquina: `npx skills install`.

## Documentación de referencia

- Estado de la migración multi-usuario y fases pendientes: `docs/MIGRACION_FASES.md` (empezar por acá).
- Estado real, API, seguridad, scripts y operación: `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`.
- Diseño objetivo y plan de migración: `docs/DOCUMENTACION_TECNICA.md`.
- Resumen rápido de instalación y despliegue: `README.md`.
