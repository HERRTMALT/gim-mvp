# Plan PWA y uso offline — fases

**Estado:** Fases 1–4 implementadas; fase 5 con verificación automática completa y pruebas manuales en dispositivos pendientes.

## Decisiones acordadas

- La instalación como PWA aplica a todos los roles, en teléfonos y computadoras.
- Offline v1: **solo portal del socio, solo lectura** (rutina, cuota, datos de pago y eventos ya cargados).
- Las escrituras (registrar entrenamiento, inscripciones a eventos, editar perfil, cambiar gimnasio o contraseña) requieren internet.
- Vigencia offline: **7 días** desde la última validación online; al reconectar se valida la sesión real y, si venció o fue revocada, se cierra sesión y se borran los datos locales.
- Sin cambios de base de datos ni de API en la v1.

## Fases

### Fase 1 — PWA instalable (HECHA)

- Manifest web en español (`display: standalone`, `start_url: /`, `scope: /`, colores).
- Íconos 192×192, 512×512, maskable y Apple touch icon 180×180 a partir de un master cuadrado; assets fuente en `src/client/assets/...`, no editar `public/`.
- Service worker de shell: precache de HTML, JS/CSS con hash e íconos; navegación red primero con fallback a `index.html`; assets con hash cache primero; limpieza de versiones viejas; **nunca cachear `/api/**`**.
- Registro del service worker solo en build/producción y aviso de actualización disponible.
- Headers `no-cache` para `sw.js` y `manifest.webmanifest` en Express y `vercel.json`; CSP con `worker-src 'self'` y `manifest-src 'self'`.
- Metas PWA/iOS en `index.html`.
- Entregable: la app se instala y el login carga sin conexión, todavía sin datos del portal offline.

### Fase 2 — Sesión offline y persistencia de datos (HECHA)

- Snapshot de sesión en IndexedDB/localStorage con datos mínimos de `AuthMe`/usuario y `cachedAt`; sin contraseña ni token de sesión.
- `AuthProvider`: si `/auth/me` falla por red y el snapshot tiene menos de 7 días, entra en modo offline autenticado; sin snapshot o vencido, muestra pantalla de “necesitás conexión”.
- Revalidación de `/auth/me` al reconectar o abrir con red; un 401 cierra sesión y purga caché.
- Limpieza de snapshot, caché de TanStack Query y datos persistidos en logout, 401 y cambio de cuenta.
- Persistencia de consultas con TanStack Query + IndexedDB usando lista blanca: `me-profile`, `me-routines`, `me-routine` (prefijo), `me-payment-info`, `me-events` y opcionalmente `me-training`; TTL de 7 días.
- Excluir explícitamente claves de admin, super_admin y autenticación.
- Entregable: sesión y datos del socio sobreviven sin conexión con vencimiento y limpieza correctos.

### Fase 3 — Portal del socio offline (solo lectura) (HECHA)

- Precarga al iniciar sesión o entrar online al portal: perfil, lista de rutinas y rutina actual.
- Banner “Sin conexión · mostrando datos guardados del [fecha y hora]” y etiqueta de última actualización.
- Páginas del socio muestran datos persistidos en lugar de errores rojos de red.
- Deshabilitar con mensaje claro las acciones de escritura: registrar/quitar entrenamiento, inscribirse/cancelarse en eventos, editar perfil, cambiar de gimnasio y cambiar contraseña.
- Login y rutas legales siguen disponibles desde el shell cacheado.
- Entregable: un socio puede consultar su rutina, cuota, datos de pago y eventos sin internet.

### Fase 4 — Instalación guiada y pulido (HECHA)

- Botón “Instalar app” siempre visible en login y ajustes salvo en modo standalone/instalada.
- Android/Chrome/Edge/escritorio: preferir el elemento nativo `<install>` (Chrome/Edge 158+); si no, `navigator.install()` (Web Install API) o capturar `beforeinstallprompt`; si no hay mecanismo nativo, guía manual.
- Guía paso a paso por plataforma: iOS Safari, iOS otro navegador (abrir en Safari), Android, escritorio y navegadores embebidos (WhatsApp, Instagram, etc.).
- Textos, estados de carga/error y ajustes de UI en teléfono y escritorio.
- Actualizar `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md` y `docs/PENDIENTES_LANZAMIENTO_MVP.md`.
- Entregable: instalación clara en Android, iOS y computadoras, con documentación al día.

### Fase 5 — Pruebas y verificación (AUTOMÁTICO HECHO; MANUAL PENDIENTE)

- [x] `npm run typecheck`, `npm test` y `npm run build`.
- [x] Tests unitarios de filtro de claves persistidas, vencimiento a 7 días, limpieza en logout/401, recarga de snapshot al reconectar y cierre con limpieza ante 401.
- [x] Tests del service worker: precache, limpieza de versiones viejas, `SKIP_WAITING`, no cachear `/api/**` ni orígenes externos, navegación red primero con fallback offline y assets caché primero.
- [x] Tests de la guía de instalación PWA por plataforma y navegador embebido.
- [ ] Pruebas manuales con build servido por Express en dispositivos reales:
  - [ ] Lighthouse/Chrome: cumple criterios de instalabilidad.
  - [ ] Android Chrome y escritorio Chrome/Edge: instalar, abrir sin red, ver rutina guardada y confirmar que las escrituras están deshabilitadas.
  - [ ] iOS Safari: agregar a pantalla de inicio y abrir sin red.
  - [ ] Logout: no quedan datos del socio en IndexedDB/localStorage (verificado en tests unitarios; falta dispositivo real).
  - [ ] Sesión vencida en servidor y reconexión: cierra sesión y borra caché (verificado en tests unitarios; falta dispositivo real).
  - [ ] El service worker no cachea respuestas `/api` (verificado en tests unitarios; falta dispositivo real).
  - [ ] Actualización de versión del service worker (verificado en tests unitarios; falta dispositivo real).
- Entregable: checklist de verificación ejecutado y documentado (automático completo; manual pendiente de dispositivos).

## Fuera de alcance de la v1

- Escrituras offline y sincronización diferida.
- Offline del panel admin o super_admin.
- Notificaciones push, background sync y publicación en tiendas de apps.
- Cachear PDFs de rutinas.

## Riesgo principal

Los datos de rutina y salud quedan guardados en el dispositivo hasta 7 días o hasta logout. Mitigación: guardar solo lo mínimo, sin token de sesión, con lista blanca de consultas, TTL y limpieza obligatoria al cerrar sesión. Documentar que en dispositivos compartidos el socio debe cerrar sesión al terminar.
