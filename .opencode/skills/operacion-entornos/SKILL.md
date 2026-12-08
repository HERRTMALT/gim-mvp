---
name: Operación de entornos
description: Cómo arrancar, detener y diagnosticar gimnasio-mvp en desarrollo local, build local, Docker y Vercel; usar ante problemas de puertos, cookies, CSRF o base de datos
---

# Operación de entornos

## Desarrollo local (recomendado, sin Docker)

```bash
npm install
cp .env.example .env
openssl rand -hex 32                      # SESSION_SECRET
npm run hash-password -- "mi-contraseña"  # opcional: OWNER_PASSWORD_HASH
npm run db:setup                          # migraciones + seed (una vez)
npm run dev
```

Cliente en `:5173`, API en `:3000/api/health`. Vite redirige `/api` al puerto 3000. Si el puerto está ocupado: `ss -ltnp | grep ':3000'` y ajustar `PORT`/proxy o liberar el PID.

## Desarrollo local con Docker Compose (3 contenedores)

Levanta `db` (Postgres 17) + `backend` (API, tsx watch) + `frontend` (Vite) en redes separadas.

```bash
cp .env.example .env   # si falta: SESSION_SECRET + OWNER_PASSWORD(_HASH)
./scripts/dev-docker.sh          # o: docker compose -f docker-compose.dev.yml up --build
./scripts/dev-docker.sh down     # detener (conserva volúmenes)
```

- Frontend: http://localhost:5173 — API: http://localhost:3000/api/health — DB: localhost:5432 (gimnasio/gimnasio/gimnasio).
- Redes: `gimnasio-dev-backend` (db/backend) y `gimnasio-dev-frontend` (+ frontend). El proxy Vite apunta a `http://backend:3000`.
- Puertos opcionales: `FRONTEND_PORT`, `BACKEND_PORT`, `DB_PORT`. `DATABASE_URL/APP_URL/COOKIE_SECURE` se fuerzan en el compose.

## Build local

```bash
npm run build
APP_URL=http://localhost:3000 COOKIE_SECURE=false NODE_ENV=production npm start
```

## Docker producción (contenedor único)

```bash
docker build -t gimnasio-mvp .
docker run -d --name gimnasio -p 3000:3000 \
  -e DATABASE_URL="postgres://usuario:clave@host:5432/gimnasio" \
  -e SESSION_SECRET="..." -e OWNER_PASSWORD_HASH='scrypt$...' \
  -e APP_URL="http://localhost:3000" -e COOKIE_SECURE=false gimnasio-mvp
```

Usa PostgreSQL (`DATABASE_URL`), no SQLite. `npm start`/el contenedor sirven API y cliente en el mismo puerto. `compose.yaml` levanta esta imagen única (requiere `DATABASE_URL` accesible).

## Vercel + Turso

- Requiere `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`: el filesystem es efímero y `data/gym.sqlite` no sirve.
- `server.js` reexporta `dist/vercel/index.js`; en serverless no hay `listen()`.
- Usá `APP_TZ` para fechas de negocio: Vercel define `TZ=:UTC`.
- Si el PDF falla solo en Vercel, revisá `includeFiles` en `vercel.json`.
- El backend acepta same-origin real por host/proto de la request (además de `APP_URL`) para reducir 403 CSRF al entrar por otra URL válida; igual conviene configurar `APP_URL` con la URL pública canónica.

## Detener

| Entorno | Acción |
| --- | --- |
| `npm run dev` | `Ctrl+C` (`concurrently -k` mata ambos hijos). |
| `npm start` | `Ctrl+C`: cierra servidor y DB en forma graceful. |
| Docker dev | `./scripts/dev-docker.sh down` (`-v` solo si querés borrar volúmenes/DB). |
| Docker (contenedor único) | `docker stop gimnasio`; luego `docker rm` si no se reutiliza. |
| Compose (prod) | `docker compose down` (`-v` solo si querés borrar volúmenes). |
| Vercel | No hay proceso: quitar dominio o borrar el deployment. Turso no se borra con eso. |

## Diagnóstico rápido

| Síntoma | Causa / solución |
| --- | --- |
| Login ok pero APIs 401 | Cookie `Secure` sobre HTTP → `COOKIE_SECURE=false`. |
| Escrituras 403 `CSRF` | Origen cross-site o no coincidente → ajustar `APP_URL` al origen público real; el server también acepta same-origin real por host. |
| `no such table: members` | Faltan migraciones → `npm run db:migrate` o `db:setup`. |
| `Configuración inválida (.env)` | `SESSION_SECRET` ausente/<32 chars o credencial faltante. |
| Fechas desfasadas | Definir `APP_TZ=America/Argentina/Buenos_Aires`. |
| Pantalla en blanco / deep link raro | Fallback SPA o error de render; revisar consola/red y que el build sirva `index.html` para rutas de UI. | 
| "No se encontraron ejercicios compatibles" | Poco equipamiento o muchas contraindicaciones. |

## Backups y secretos

- Copiar `gym.sqlite` junto con `-wal` y `-shm`, o usar `sqlite3 data/gym.sqlite ".backup '/tmp/gym-backup.sqlite'"`. Mejor parar el servicio primero.
- Cambiar contraseña: `npm run hash-password -- "nueva-clave"`, pegar el hash y borrar `OWNER_PASSWORD`. Eso invalida todas las sesiones.
- Los datos de salud y los backups son sensibles: permisos restringidos y nunca en repositorios ni canales públicos. No imprimas valores de `.env*`; la skill `verificacion-gimnasio` prohíbe editarlos.
