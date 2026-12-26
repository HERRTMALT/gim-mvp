# Plan PWA offline con paridad funcional — fases de implementación

**Estado:** Fase 0 documentada; fases 1–5 planificadas sin implementar.
**Punto de partida:** fases 1–5 de `docs/PLAN_PWA_OFFLINE.md` (PWA instalable, sesión offline y portal del socio de solo lectura).
**Objetivo:** que todos los usuarios (`member`, `admin` y `super_admin`) puedan usar el sistema desde la PWA sin conexión con la misma experiencia que online: leer datos guardados en el dispositivo, realizar operaciones con normalidad y sincronizarlas automáticamente al recuperar internet.

## Alcance

- **Roles incluidos:** `member`, `admin` y `super_admin`.
- **Datos offline:** cada usuario accede solo a los datos de su cuenta, su gimnasio o su ámbito de plataforma según el rol.
- **Seguridad:** los datos locales se guardan cifrados y aislados por usuario en el dispositivo; no se guardan tokens de sesión en `localStorage`.
- **Fuente de verdad:** el servidor sigue siendo autoritativo. La app funciona local-first y el servidor valida reglas de negocio al sincronizar.
- **Sincronización:** las operaciones se encolan en el dispositivo y se transmiten automáticamente al volver la conexión, con idempotencia y manejo explícito de conflictos.
- **Sin caché de API en el service worker:** el service worker sigue cacheando solo shell y assets; los datos viven en la base local de la app.

## Decisiones base

Estas decisiones guían el diseño y deben confirmarse antes de comenzar la Fase 1:

- **Vigencia offline propuesta:** 30 días para lectura y operaciones pendientes; al reconectar siempre se revalida la sesión contra el servidor.
- **Escrituras offline:** todas las operaciones habituales de cada rol que puedan expresarse como operaciones idempotentes y validarse al sincronizar.
- **Operaciones online-only:** login y verificación por email, cambio de contraseña, baja de gimnasio, eliminación de cuenta, unirse a un gimnasio con contraseña, importación/exportación de datos y descarga de PDFs.
- **Conflictos:** no se pisan datos en silencio. Si una operación es rechazada o entra en conflicto, queda guardada en el dispositivo para reintentar, revisar o descartar.
- **Logout con pendientes:** se avisa al usuario y se ofrece sincronizar o descartar explícitamente; nunca se borran cambios sin confirmación.
- **Efectos secundarios:** emails, recordatorios, auditoría, generación de rutinas y PDFs se ejecutan en el servidor cuando la operación se sincroniza.

## Limitantes del estado actual

- Solo `member` tiene snapshot y datos offline; `admin` y `super_admin` necesitan conexión para usar el panel.
- La precarga automática de `MemberLayout` solo trae perfil, lista de rutinas y rutina actual; el resto de los datos existe offline únicamente si el socio visitó esas pantallas online.
- Las consultas de entrenamiento se cachean por rango de fechas, por lo que otros períodos pueden faltar.
- No hay caché de PDFs ni datos administrativos.
- Todas las escrituras están deshabilitadas sin conexión.
- No hay cola de operaciones, reintentos, idempotencia, IDs temporales ni resolución de conflictos.
- El snapshot de sesión y las consultas vencen a los 7 días; no hay sincronización en segundo plano ni actualización incremental.

## Arquitectura objetivo

### Almacenamiento local seguro

- Base local en IndexedDB, separada por `userId`, rol y gimnasio.
- Cifrado con WebCrypto (`AES-GCM`). La clave se guarda en el dispositivo como clave no exportable o se deriva de una contraseña/PIN según la política que se defina.
- Sin almacenar cookies de sesión ni tokens sensibles en almacenamiento accesible por JavaScript.
- Datos de salud: cifrados, sin logs, sin exportación offline y con borrado explícito.
- Solicitud de almacenamiento persistente (`navigator.storage.persist()`) cuando esté disponible.
- Limpieza obligatoria de datos y cola en logout, cambio de cuenta y 401 definitivo.

### Capa de lectura

- Precarga por rol de todo lo necesario para operar sin conexión.
- Lectura instantánea desde IndexedDB y revalidación en segundo plano al recuperar red.
- Sincronización incremental por `updated_at` o versión para evitar descargar todo nuevamente.
- Búsqueda, filtros y paginación locales sobre IndexedDB.
- Indicador visible de última sincronización, datos pendientes y errores.

### Capa de escritura (outbox universal)

- Toda mutación pasa por una cola local con: UUID de operación, usuario, endpoint, payload, versión base, dependencias, estado (`pending`, `syncing`, `failed`, `conflict`) e intentos.
- Actualización optimista inmediata de la caché local para que la UI responda como online.
- IDs temporales para entidades creadas offline y resolución de dependencias cuando el servidor devuelve los IDs reales.
- Motor de sincronización serializado por usuario, con reintentos y backoff.
- Disparadores: evento `online`, apertura/enfoque de la PWA, inicio de sesión y Background Sync donde exista.

### Servidor e idempotencia

- Middleware o servicio transversal de idempotencia con tabla nueva de operaciones sincronizadas (`user_id`, `operation_id`, endpoint, hash del payload, respuesta guardada y estado).
- Reintentar una operación ya procesada devuelve el mismo resultado sin duplicar datos.
- Control optimista por versión/`updated_at` en entidades editables; conflicto explícito si otro dispositivo modificó el mismo registro.
- Respuestas canónicas para reconciliar el estado local.
- Códigos de error estándar: `VALIDATION_ERROR`, `CONFLICT`, `FORBIDDEN`, `NOT_FOUND`, `GONE`.
- Validaciones de negocio al sincronizar: cupos, fechas límite, precios históricos, permisos, estado de suscripción del gimnasio, sesión vigente.

### Límites de plataforma

- En Android/Chrome puede usarse Background Sync con la app cerrada.
- En iOS Safari no hay Background Sync confiable: la sincronización ocurre al abrir o enfocar la PWA.
- Si la sesión fue revocada o el usuario cambió, la app pausa la sincronización, pide reautenticación y conserva la cola de forma segura.

## Matriz inicial de operaciones

### Socio (`member`)

- **Offline con cola:** perfil, entrenamientos (registrar/quitar), inscripción y cancelación en eventos.
- **Lectura offline:** perfil, cuota, datos de pago, rutinas e historial, eventos, entrenamientos.
- **Online-only:** cambio de contraseña, baja de gimnasio, eliminación de cuenta, elegir/unirse a gimnasio.

### Admin (`admin`)

- **Offline con cola:** alta y edición de socios, datos de salud, cuotas, planes, eventos, rutinas, datos de pago y ajustes del gimnasio.
- **Lectura offline:** dashboard, socios, salud, cuotas, planes, rutinas, eventos y configuración del gimnasio.
- **Online-only:** importación/exportación de datos y descarga de PDFs; operaciones que requieran confirmación inmediata del servidor se clasifican en Fase 0.

### Super admin (`super_admin`)

- **Offline con cola:** gimnasios, admins, suscripciones, planes de plataforma y configuración permitida.
- **Lectura offline:** gimnasios, admins, suscripciones y auditoría reciente.
- **Online-only:** operaciones de seguridad, credenciales y cualquier acción de plataforma que la matriz de Fase 0 marque como sensible.

## Fases de implementación

### Fase 0 — Decisiones y contratos (HECHA)

**Objetivo:** cerrar el contrato funcional y técnico antes de modificar el almacenamiento o las APIs.

Documento de contratos: `docs/CONTRATOS_SYNC_OFFLINE.md`.

Entregables:
- Catálogo completo de operaciones por rol con clasificación offline/online-only.
- Matriz de conflictos y reglas de negocio por entidad.
- Modelo de cifrado local, desbloqueo, TTL y política de logout con pendientes.
- Contrato de sincronización: `Idempotency-Key`, IDs temporales, errores estándar y respuestas canónicas.
- Modelo de datos local por rol y estrategia de precarga/sincronización incremental.
- Documento de contratos en `docs/` y actualización de este plan.

Criterio de done:
- No quedan operaciones sin clasificar ni reglas de conflicto ambiguas.

### Fase 1 — Infraestructura local-first transversal

**Objetivo:** construir la base común para todos los roles y validarla con una operación piloto.

Cambios:
- Módulo de almacenamiento local cifrado en IndexedDB (`src/client/lib/offline/`).
- Cola de operaciones con estados, dependencias e IDs temporales.
- Motor de sincronización con reintentos, backoff, disparadores y reconciliación.
- Middleware/servicio de idempotencia en servidor y migración SQL nueva en `supabase/migrations/` (regenerar `migrations.generated.ts` con `npm run migrations:generate`).
- Sincronización incremental y UI de estado de sincronización/pendientes.
- Adaptación de `src/client/lib/query-client.ts`, `auth.tsx` y `api.ts` para leer/escribir contra la capa local.
- Prueba piloto con una operación de bajo riesgo.

Criterio de done:
- Una operación creada offline sobrevive a cierre/reapertura de la PWA, se sincroniza una sola vez al reconectar y reconcilia su ID con el servidor.

### Fase 2 — Paridad completa del socio

**Objetivo:** llevar el portal del socio a paridad total offline.

Cambios:
- Precarga completa del portal: perfil, cuota, pagos, rutinas e historial, eventos, entrenamientos y PDFs según decisión de alcance.
- Escrituras offline de entrenamientos, eventos y perfil con UI optimista.
- Bandeja de pendientes/fallos/conflictos y estados de sincronización por pantalla.
- Pruebas de reconexión, modo avión y conflicto de cupo/plazo en eventos.

Criterio de done:
- Un socio puede usar su portal sin conexión de forma normal y al reconectar todo queda sincronizado o correctamente informado.

### Fase 3 — Paridad del panel admin

**Objetivo:** que el admin opere su gimnasio sin conexión con datos precargados y cola de escrituras.

Cambios:
- Precarga y lectura offline de socios, salud, cuotas, planes, rutinas, eventos y configuración.
- Búsqueda, filtros y paginación locales.
- Escrituras offline con cola y validaciones diferidas.
- Manejo específico de reglas de negocio: precios históricos, cuotas, generación de rutinas y datos de salud.
- Operaciones administrativas sensibles según la matriz de Fase 0.
- Aislamiento estricto de datos por gimnasio.

Criterio de done:
- Un admin puede gestionar su gimnasio sin conexión dentro de las operaciones permitidas, sin mezclar datos de otro gimnasio y con conflictos visibles.

### Fase 4 — Paridad del super admin

**Objetivo:** operar la plataforma desde la PWA con el mismo modelo local-first.

Cambios:
- Lectura offline de gimnasios, admins, suscripciones y auditoría reciente.
- Escrituras offline permitidas por la matriz, con conflictos y permisos de plataforma.
- Aislamiento de datos entre tenants y roles en la base local.
- Respeto de operaciones online-only de seguridad.

Criterio de done:
- El super admin puede consultar y operar lo permitido sin conexión, sin exponer datos de un rol o tenant a otro.

### Fase 5 — Endurecimiento, pruebas y despliegue

**Objetivo:** validar seguridad, estabilidad y experiencia real en dispositivos.

Pruebas:
- Unitarios: cifrado, aislamiento por usuario, cola, dependencias, reintentos, TTL y limpieza.
- API: doble envío, timeout, conflicto de versión, permisos revocados y sesión vencida.
- Integración/E2E: modo avión, cierre/reapertura de PWA, dos pestañas, dos dispositivos, cambio de cuenta, logout con pendientes y actualización de service worker.
- Matriz manual: Android Chrome, iOS Safari/PWA y escritorio.

Despliegue:
- Gradual por rol: socio → admin → super admin.
- Actualización de `docs/PLAN_PWA_OFFLINE.md`, `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`, `docs/SEGURIDAD.md` y `docs/PENDIENTES_LANZAMIENTO_MVP.md` a medida que cada fase se implemente.
