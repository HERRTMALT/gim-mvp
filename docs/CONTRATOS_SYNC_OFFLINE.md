# Contratos de sincronización offline — Fase 0

Documento de decisiones y contratos para la PWA local-first descrita en
`docs/PLAN_PWA_OFFLINE_PARIDAD.md`. Esta fase no implementa código: fija las
reglas que deben respetar las fases siguientes.

## 1. Decisiones adoptadas

| Tema | Decisión |
| --- | --- |
| Rol | `member`, `admin` y `super_admin` |
| Modelo | Local-first: lectura desde IndexedDB local y sincronización con servidor autoritativo |
| Vigencia offline | 30 días para snapshot de sesión, caché y operaciones pendientes; al reconectar se revalida contra el servidor |
| Cifrado local | AES-GCM 256 con clave no exportable por usuario/dispositivo; datos y cola separados por `userId` |
| Sesión | Sin tokens en `localStorage`; cookies `httpOnly` siguen siendo la sesión real |
| Escrituras | Cola local (outbox) con operaciones optimistas, reintentos e idempotencia |
| Conflictos | No se pisa información en silencio: la operación queda en estado `conflict` para revisión |
| Rechazo de negocio | La operación queda `failed` con el error del servidor y opciones de reintentar o descartar |
| Logout con pendientes | Avisar y ofrecer sincronizar o descartar explícitamente |
| Efectos secundarios | Emails, recordatorios, auditoría, PDFs y generación de rutinas se ejecutan en servidor al sincronizar |
| Service worker | Solo shell/assets; nunca cachea `/api/**` |

### Operaciones online-only

Quedan fuera de la cola offline:

- Login, registro, verificación de ingreso por email, recuperación y cambio de contraseña.
- Baja de gimnasio, eliminación de cuenta y unirse a un gimnasio con contraseña.
- Importación/exportación de datos (`/api/data/*`, `/api/members/:id/health/export`).
- Descarga de PDFs de rutinas.
- Eliminación de gimnasios/admins y cambios de credenciales o contraseñas de cuentas.
- Ejecución de jobs (`POST /api/general/billing/run`, cron de recordatorios).
- Exportación/borrado de salud (`GET .../health/export`, `DELETE .../health`).
- Merge de socios (`POST /api/members/:id/merge`).

Estas operaciones muestran un aviso claro de que requieren conexión.

## 2. Almacenamiento local

### 2.1. Separación por usuario

Cada cuenta usa un namespace lógico `u:<userId>` con estas colecciones:

| Colección | Contenido | Índices principales |
| --- | --- | --- |
| `session` | Snapshot cifrado de `AuthMe`, rol, gimnasio, `cachedAt` | — |
| `sync_state` | Última sincronización y cursores por colección | `collection` |
| `members` | Lista y detalle de socios del gimnasio | `id`, `dni`, `email`, `status` |
| `health` | Datos de salud por socio (solo `admin`) | `memberId` |
| `plans` | Planes del gimnasio | `id` |
| `memberships` | Cuotas por socio | `memberId`, `status` |
| `routines` | Resumen y detalle de rutinas | `id`, `memberId` |
| `events` | Eventos e inscripciones | `id`, `eventAt` |
| `workout_logs` | Entrenamientos del socio | `memberId`, `performedOn` |
| `gym_settings` | Portal, apariencia, recordatorios, pagos del gimnasio | `key` |
| `dashboard` | Último resumen del dashboard admin | — |
| `exercises` | Catálogo de ejercicios | `id` |
| `platform` | Gimnasios, admins, suscripciones, pagos y auditoría reciente (`super_admin`) | `id` |
| `outbox` | Operaciones pendientes, fallidas y en conflicto | `userId`, `status`, `createdAt` |

### 2.2. Cifrado

- Algoritmo: AES-GCM 256.
- Clave: `CryptoKey` no exportable generada por usuario/dispositivo con
  `crypto.subtle.generateKey`, guardada en IndexedDB. No se serializa ni se
  envía al servidor.
- Cada registro guarda `{ v, iv, ciphertext }`; el IV es aleatorio de 96 bits
  por escritura.
- Additional Authenticated Data (AAD): `userId`, nombre de colección, clave del
  registro y versión de esquema local.
- Si el navegador no soporta WebCrypto o IndexedDB, el offline se deshabilita
  de forma segura y se informa al usuario.
- Crypto-shredding: borrar la clave de un usuario invalida todos sus datos
  locales.

### 2.3. Ciclo de vida de la sesión offline

- La sesión offline es válida hasta 30 días desde la última validación online.
- Al abrir con red o reconectar se consulta `/api/auth/me`; si responde 401, se
  pausa la sincronización y se pide reautenticación.
- Con 401 y operaciones pendientes: no se borra la cola. Si inicia sesión el
  mismo usuario, se retoma; si inicia otra cuenta, se avisa y se purga la cola
  y los datos del usuario anterior antes de continuar.
- Logout explícito con pendientes: diálogo con “Sincronizar y salir” (si hay
  red) o “Descartar cambios y salir”. Nunca se descarta en silencio.
- Un logout normal sin pendientes borra snapshot, datos, clave y cola del
  usuario.

## 3. Protocolo de sincronización

### 3.1. Encabezados HTTP

Toda operación que salga del outbox envía:

- `Idempotency-Key: <uuid v4>`: identificador único de la operación generado en
  el dispositivo. Se mantiene igual en todos los reintentos.
- `X-Base-Version: <updatedAt o version>`: obligatorio en operaciones de
  actualización/borrado que dependan de una entidad existente. El valor es la
  versión de la copia local sobre la que se aplicó el cambio.
- Cabeceras normales de sesión/CSRF ya existentes.

Las operaciones de creación no envían `X-Base-Version`.

### 3.2. Operación local (outbox)

```ts
type OfflineOperation = {
  id: string; // UUID usado como Idempotency-Key
  userId: number;
  role: 'member' | 'admin' | 'super_admin';
  kind: string; // clave del catálogo, por ejemplo member.training.create
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string; // puede contener referencias a operaciones previas
  body?: unknown;
  baseVersion?: string;
  entityRef?: { type: string; tempId: string };
  dependsOn?: string[];
  createdAt: string; // ISO del dispositivo
  attempts: number;
  status: 'pending' | 'syncing' | 'failed' | 'conflict';
  lastError?: { code: string; message: string; details?: unknown };
};
```

Las operaciones se procesan en orden de dependencias y luego por `createdAt`.
Un mismo usuario tiene un único worker de sincronización; si hay varias
pestañas, se coordinan con `BroadcastChannel`/Web Locks para evitar envíos
duplicados.

### 3.3. IDs temporales y dependencias

- Una entidad creada offline recibe un ID temporal `tmp:<uuid>`.
- La operación que la crea guarda `entityRef`.
- Operaciones hijas declaran `dependsOn` y referencian la entidad como
  `{{op:<id>:entity.id}}` en path/body.
- Al completarse la operación padre, el motor reemplaza las referencias con el
  ID devuelto por el servidor y actualiza la caché local.
- Si la operación padre falla, las hijas quedan bloqueadas en estado `failed`
  hasta que el usuario resuelva o descarte la cadena.

### 3.4. Reintentos

- Errores de red, timeout, 408, 429 y 5xx: reintento con backoff exponencial
  (2 s → 5 s → 15 s → 60 s → máximo 5 min).
- 401: pausa la cola y pide reautenticación.
- 400, 403, 404, 409, 422: no se reintentan automáticamente; pasan a `failed` o
  `conflict` según corresponda.
- Disparadores: evento `online`, `visibilitychange` al volver a visible, inicio
  de la PWA, inicio de sesión y Background Sync donde exista.

### 3.5. Idempotencia en servidor

- Tabla nueva `sync_operations` (migración SQL en `supabase/migrations/`):
  - `user_id`, `operation_id` (único compuesto), `method`, `path`,
    `request_hash`, `status_code`, `response_body`, `created_at`,
    `completed_at`.
- Flujo:
  1. Si no existe la operación, se registra como en proceso y se ejecuta el
     handler.
  2. Si termina en 2xx, se guarda la respuesta y se devuelve.
  3. Un reintento con la misma `Idempotency-Key` y mismo hash devuelve la
     respuesta original sin reejecutar efectos secundarios.
  4. Misma clave con distinto método/path/hash devuelve `409 IDEMPOTENCY_CONFLICT`.
  5. Si está en proceso, devuelve `409 IDEMPOTENCY_IN_PROGRESS` con
     `details.retryAfterSeconds`.
- No se almacenan respuestas 401, 408, 429 ni 5xx para permitir reintentos
  limpios. Los 4xx de negocio deterministas no generan efectos secundarios;
  pueden devolverse directamente.
- Retención mínima: 30 días, con limpieza posterior.

## 4. Errores y respuestas

Formato de error existente:

```json
{ "error": { "code": "CONFLICT", "message": "Mensaje claro", "details": {} } }
```

Códigos usados por la sincronización:

| Código | HTTP | Significado en outbox |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | `failed` permanente, requiere edición o descarte |
| `UNAUTHORIZED` | 401 | pausa global, reautenticar |
| `FORBIDDEN` | 403 | `failed` permanente |
| `NOT_FOUND` | 404 | `failed`; en borrados idempotentes puede tratarse como éxito |
| `CONFLICT` | 409 | `conflict` si `details.current` existe; si no, `failed` |
| `IDEMPOTENCY_CONFLICT` | 409 | `failed` técnico, no reintentar |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | reintentar según `retryAfterSeconds` |
| `RATE_LIMITED` | 429 | reintentar según `retryAfterSeconds` |
| 5xx / red | — | reintento con backoff |

Las respuestas exitosas mantienen las formas actuales (`{ member }`,
`{ routine }`, `{ event }`, etc.) y representan el estado canónico que
reemplaza al optimista local.

## 5. Catálogo de operaciones por rol

### 5.1. Socio (`member`)

| Operación | Endpoint | Offline | Notas |
| --- | --- | --- | --- |
| Leer perfil | `GET /api/me/profile` | Sí | Precargado |
| Leer pago | `GET /api/me/payment-info` | Sí | Precargado |
| Editar perfil | `PATCH /api/me/profile` | Cola | Conflicto por `X-Base-Version`; LWW solo si se define por campo |
| Leer gimnasios | `GET /api/me/gyms` | Sí | Lista cacheada; unirse es online-only |
| Unirse a gimnasio | `POST /api/me/join-gym` | No | Credenciales del portal |
| Baja de gimnasio | `POST /api/me/leave-gym` | No | Acción sensible |
| Eliminar cuenta | `DELETE /api/me/account` | No | Acción irreversible |
| Leer rutinas | `GET /api/me/routines`, `GET /api/me/routines/:id` | Sí | Todas precargadas |
| Leer entrenamientos | `GET /api/me/training` | Sí | Normalizado por fecha local |
| Registrar entrenamiento | `POST /api/me/training` | Cola | Upsert idempotente por rutina/día/fecha |
| Quitar entrenamiento | `DELETE /api/me/training/:id` | Cola | Borrar inexistente puede responder éxito |
| Leer eventos | `GET /api/me/events`, `GET /api/me/events/:id` | Sí | Precargado |
| Inscribirse | `POST /api/me/events/:id/inscriptions` | Cola | Servidor revalida cupo/cierre/duplicado |
| Cancelar inscripción | `DELETE /api/me/events/:id/inscriptions` | Cola | Servidor revalida plazo |

### 5.2. Admin (`admin`)

| Operación | Endpoint | Offline | Notas |
| --- | --- | --- | --- |
| Dashboard | `GET /api/dashboard` | Sí | Último snapshot |
| Listar/ver socios | `GET /api/members`, `GET /api/members/:id` | Sí | Búsqueda/paginación local |
| Crear socio | `POST /api/members` | Cola | ID temporal; duplicado se valida al sincronizar |
| Crear pase rápido | `POST /api/members/quick-day-pass` | Cola | Puede crear socio + cuota |
| Editar socio | `PATCH /api/members/:id` | Cola | `X-Base-Version`; incluye salud cifrada |
| Archivar socio | `POST /api/members/:id/archive` | Cola | Nunca borra historial |
| Pase por día a socio | `POST /api/members/:id/day-pass` | Cola | Depende de alta de socio si es nuevo |
| Crear cuota | `POST /api/members/:id/memberships` | Cola | Depende de socio; precio histórico en servidor |
| Anular cuota | `POST /api/members/:id/memberships/:membershipId/void` | Cola | Depende de cuota/socio |
| Duplicados | `GET /api/members/:id/duplicates` | Sí/no | Puede calcularse local con socios cacheados; validación final al sincronizar |
| Merge de socios | `POST /api/members/:id/merge` | No | Irreversible |
| Exportar/borrar salud | `GET .../health/export`, `DELETE .../health` | No | Datos sensibles |
| Ajustar planes | `GET /api/plans`, `PATCH /api/plans/:id` | Lectura sí / escritura cola | LWW aceptado en precio |
| Eventos admin | `GET/POST/PUT/PATCH /api/gym/events*`, `GET .../inscriptions` | Lectura sí / escritura cola | Validar transiciones al sincronizar |
| Ajustes gimnasio | `GET/PUT /api/gym/appearance`, `/reminders`, `/payment-info` | Lectura sí / escritura cola | LWW aceptado |
| Portal de socios | `GET /api/gym/portal` | Sí | `PUT /api/gym/portal` con contraseña es online-only; cambios sin contraseña se pueden encolar |
| Cuentas del gimnasio | `GET /api/gym/users` | Sí | Cambio de estado/reset de contraseña online-only |
| Datos de plataforma | `GET /api/gym/platform-payment-info` | Sí | Solo lectura cacheada |
| Ejercicios | `GET /api/exercises` | Sí | Catálogo precargado |
| Rutinas | `GET /api/routines/:id`, `PATCH /api/routines/:id` | Lectura sí / edición manual cola | `X-Base-Version`; versionado inmutable |
| Preview/generar/regenerar rutina | `POST /api/members/:memberId/routines/preview`, `POST .../routines`, `POST /api/routines/:id/regenerate` | Fase 3 | Preview online o motor compartido; generación puede encolarse con estado pendiente |
| PDF de rutina | `GET /api/routines/:id/pdf` | No | Descarga online |
| Importar/exportar | `/api/data/*` | No | Archivos y procesos masivos |

### 5.3. Super admin (`super_admin`)

| Operación | Endpoint | Offline | Notas |
| --- | --- | --- | --- |
| Gimnasios | `GET /api/general/gyms`, `GET /api/general/gyms/:id` | Sí | Precargado |
| Crear/editar gimnasio | `POST /api/general/gyms`, `PATCH /api/general/gyms/:id` | Cola | Slug único y credenciales iniciales cifradas |
| Cambiar estado gimnasio | `PATCH /api/general/gyms/:id/status` | Cola | Conflicto por versión |
| Eliminar gimnasio | `DELETE /api/general/gyms/:id` | No | Irreversible |
| Pagos de suscripción | `GET/POST/PATCH .../payments`, `POST .../void` | Lectura sí / escritura cola | LWW/versión |
| Datos de pago plataforma | `GET/PUT /api/general/payment-info` | Lectura sí / escritura cola | LWW |
| Admins | `GET/POST/PATCH /api/general/admins` | Cola parcial | Cambios de contraseña/estado críticos online-only |
| Eliminar admin | `DELETE /api/general/admins/:id` | No | Irreversible |
| Correr billing | `POST /api/general/billing/run` | No | Job de servidor |
| Auditoría | `GET /api/general/audit-logs*` | Lectura parcial | Precargar recientes; filtros/búsqueda profunda online |

## 6. Matriz de conflictos y validación

| Entidad | Detección | Si hay conflicto |
| --- | --- | --- |
| Socio (`PATCH`, `archive`) | `X-Base-Version` vs `updated_at` | `conflict` con entidad actual en `details.current` |
| Salud | Incluida en edición de socio; versión de socio | Igual que socio; nunca se loguea contenido |
| Cuota / anulación | La operación hija valida estado actual en servidor | `failed` con motivo (ya anulada, socio archivado, etc.) |
| Plan | Última escritura gana | Se aplica y se guarda canónica |
| Evento / inscripción | Versión en edición admin; cupo/plazo/duplicado en inscripción | `conflict` o `failed` con motivo claro |
| Rutina manual | `X-Base-Version` (versión inmutable: editar crea nueva versión o actualiza según endpoint) | `conflict`; no se sobrescribe una versión generada por otro |
| Entrenamiento | Upsert por rutina+día+fecha | Idempotente: mismo estado devuelve éxito |
| Gimnasio / admin plataforma | `X-Base-Version` | `conflict` con entidad actual |
| Ajustes simples | Última escritura gana | Se aplica y se guarda canónica |

Al resolver un conflicto, el usuario puede:
- **Revisar** el valor actual del servidor y el cambio local.
- **Reintentar sobre la versión actual** (reenvía con nueva `X-Base-Version`).
- **Descartar** el cambio local.

## 7. Sincronización de lectura

- Al iniciar sesión online o recuperar red se actualiza el snapshot por rol.
- Sincronización incremental usando `updated_at` o `version` cuando el recurso
  lo exponga; si no existe, se refetch de la colección completa por ser de
  tamaño acotado.
- Colecciones grandes (auditoría, historial) se cachean por ventana reciente y
  el resto queda online.
- La UI muestra `lastSyncAt` por colección y un estado global (“Sincronizado”,
  “X pendientes”, “Sin conexión”).
- Las lecturas locales nunca se bloquean esperando red; si hay red se revalida
  en segundo plano sin parpadeo.

## 8. Criterio de cierre de Fase 0

- [x] Decisiones de alcance, seguridad, TTL, conflictos y logout documentadas.
- [x] Modelo de almacenamiento local y cifrado definido.
- [x] Protocolo de sincronización, idempotencia, errores e IDs temporales definidos.
- [x] Catálogo de operaciones por rol clasificado.
- [x] Matriz de conflictos y validaciones definida.
- [ ] Implementación de cualquiera de estos contratos (corresponde a Fases 1–5).
