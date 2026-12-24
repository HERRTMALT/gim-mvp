import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env, isProduction } from './config/env';
import { AppError } from './shared/errors';
import {
  requireAuth,
  requirePasswordChanged,
  requireRole,
  requireSameOrigin,
} from './modules/auth/middleware';
import { authRouter } from './modules/auth/routes';
import { dashboardRouter } from './modules/dashboard/routes';
import { dataRouter } from './modules/data/routes';
import { adminEventsRouter, memberEventsRouter } from './modules/events/routes';
import { generalRouter } from './modules/general/routes';
import { gymRouter } from './modules/gym/routes';
import { meRouter } from './modules/me/routes';
import { membersRouter } from './modules/members/routes';
import { plansRouter } from './modules/plans/routes';
import {
  exercisesRouter,
  memberRoutinesRouter,
  routinesRouter,
} from './modules/routines/routes';
import { cronRouter } from './modules/reminders/routes';
import { webhooksRouter } from './modules/webhooks/routes';
import { auditRouter } from './modules/audit/routes';

export const logger = pino({
  level: env.LOG_LEVEL,
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard' },
      },
});

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  app.use(express.json({ limit: '3mb' }));
  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));

  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, app: 'gimnasio-mvp' });
  });

  // Brevo llama desde sus servidores, sin Origin ni sesión: se monta antes de
  // CSRF y de `requireAuth`, y se autentica con un bearer token propio.
  app.use('/api/webhooks', webhooksRouter);

  // El cron de Vercel también entra sin sesión; se protege con CRON_SECRET.
  app.use('/api/cron', cronRouter);

  app.use('/api', requireSameOrigin);
  app.use('/api/auth', authRouter);

  app.use('/api', requireAuth);
  app.use('/api', requirePasswordChanged);
  app.use('/api/me', requireRole('member'), meRouter);
  app.use('/api/me/events', requireRole('member'), memberEventsRouter);
  app.use('/api/general/audit-logs', requireRole('super_admin'), auditRouter);
  app.use('/api/general', requireRole('super_admin'), generalRouter);
  app.use('/api/gym', requireRole('admin'), gymRouter);
  app.use('/api/gym/events', requireRole('admin'), adminEventsRouter);

  // Desde acá solo el admin del gimnasio; el super_admin no ve datos de socios.
  app.use('/api', requireRole('admin'));
  app.use('/api/members/:memberId/routines', memberRoutinesRouter);
  app.use('/api/members', membersRouter);
  app.use('/api/plans', plansRouter);
  app.use('/api/data', dataRouter);
  app.use('/api/routines', routinesRouter);
  app.use('/api/exercises', exercisesRouter);
  app.use('/api/dashboard', dashboardRouter);

  app.use('/api', (_request, response) => {
    response.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Endpoint no encontrado' },
    });
  });

  // `public/` es la salida del build del cliente (y la carpeta que sirve
  // Vercel como CDN). `dist/client` se mantiene como compatibilidad con
  // instalaciones viejas.
  const clientDir = [
    join(process.cwd(), 'public'),
    join(process.cwd(), 'dist/client'),
  ].find((directory) => existsSync(directory));

  if (clientDir) {
    // El HTML de entrada nunca se cachea: un index.html viejo puede apuntar a
    // assets con hash que ya no existen y dejar la app en blanco.
    app.use(
      express.static(clientDir, {
        index: false,
        setHeaders: (response, filePath) => {
          const fileName = basename(filePath);
          if (extname(filePath) === '.html') {
            response.setHeader('Cache-Control', 'no-store, must-revalidate');
          } else if (fileName === 'sw.js' || fileName === 'manifest.webmanifest') {
            response.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.use((request, response, next) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        next();
        return;
      }
      if (request.path.startsWith('/api')) {
        next();
        return;
      }
      // SPA fallback solo para navegación (rutas sin extensión). Si falta un
      // asset, devolvemos 404 en vez de index.html: un módulo que recibe HTML
      // falla al ejecutarse y deja la pantalla en blanco.
      const isNavigationRequest =
        extname(request.path) === '' && request.accepts('html') !== false;
      if (!isNavigationRequest) {
        next();
        return;
      }
      response.setHeader('Cache-Control', 'no-store, must-revalidate');
      response.sendFile(join(clientDir, 'index.html'));
    });
  }

  app.use((error: unknown, request: Request, response: Response, _next: NextFunction) => {
    const requestLogger = (request as Request & { log?: typeof logger }).log ?? logger;

    if (error instanceof AppError) {
      requestLogger.warn({ err: error, code: error.code }, error.message);
      response.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
      return;
    }

    requestLogger.error({ err: error }, 'Error no controlado');
    response.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un error inesperado. Intentá de nuevo.',
      },
    });
  });

  return app;
}
