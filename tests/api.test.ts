import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';

// El token del enlace solo existe en el correo (en DB se guarda su hash).
//interceptamos la función para poder completar el flujo en tests.
const { verificationEmails } = vi.hoisted(() => ({
  verificationEmails: [] as { to: string; verifyUrl: string }[],
}));

vi.mock('../src/server/infra/email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/server/infra/email')>();
  return {
    ...actual,
    sendLoginVerificationEmail: vi.fn(async (to: string, verifyUrl: string) => {
      verificationEmails.push({ to, verifyUrl });
      return { ok: true as const };
    }),
  };
});

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-con-mas-de-32-caracteres-para-firmar';
process.env.OWNER_EMAIL = 'admin@gimnasio.local';
process.env.OWNER_PASSWORD = 'clave-de-prueba';
process.env.OWNER_PASSWORD_HASH = '';
process.env.SUPER_ADMIN_EMAIL = 'super@plataforma.com';
process.env.SUPER_ADMIN_PASSWORD = 'clave-super-admin';
process.env.GYM_NAME = 'Gimnasio Test';
process.env.GYM_SLUG = 'default';
process.env.APP_URL = 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';

const OWNER_EMAIL = 'admin@gimnasio.local';
const OWNER_PASSWORD = 'clave-de-prueba';
const PORTAL_PASSWORD = 'portal-clave-123';
const stamp = Date.now();

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);
const describeApi = hasTestDatabase ? describe : describe.skip;

let app: Express;
let closeDb: () => Promise<void>;
let defaultGymId: number;

describeApi('API con PostgreSQL', () => {
  beforeAll(async () => {
    const [{ createApp }, { runMigrations }, { seedDatabase }, db] = await Promise.all([
      import('../src/server/app'),
      import('../src/server/infra/db/migrate'),
      import('../src/server/infra/db/seed'),
      import('../src/server/infra/db/index'),
    ]);
    await runMigrations();
    await seedDatabase();
    await db.execute('DELETE FROM rate_limit_counters');
    // El gym semilla nace basic (producto). Las suites usan el default como gimnasio premium.
    await db.execute("UPDATE gyms SET plan = 'premium' WHERE slug = 'default'");
    const defaultGym = await db.queryOne<{ id: number }>(
      "SELECT id FROM gyms WHERE slug = 'default'",
    );
    defaultGymId = defaultGym!.id;
    app = createApp();
    closeDb = db.closeDb;
  });

  afterAll(async () => {
    await closeDb?.();
  });

  async function loginAgent(email = OWNER_EMAIL, password = OWNER_PASSWORD) {
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    if (login.body.verificationRequired) {
      const normalizedEmail = email.trim().toLowerCase();
      const sent = verificationEmails.filter((item) => item.to === normalizedEmail).at(-1);
      expect(sent, `Falta el correo de verificación de ${normalizedEmail}`).toBeTruthy();
      const token = new URL(sent!.verifyUrl).searchParams.get('token');
      expect(token).toBeTruthy();
      await agent
        .post('/api/auth/login/verify')
        .send({ token })
        .expect(200);
      const pending = await agent.get('/api/auth/login/pending').expect(200);
      expect(pending.body.verified).toBe(true);
    }
    return agent;
  }

  const MEMBER_PASSWORD = 'clave-socio-123';

  async function registerMember(input: {
    email: string;
    firstName: string;
    lastName: string;
    password?: string;
    dni?: string;
    phone?: string;
  }) {
    return request(app)
      .post('/api/auth/register')
      .send({
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        password: input.password ?? MEMBER_PASSWORD,
        ...(input.dni !== undefined ? { dni: input.dni } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      })
      .expect(201);
  }

  async function joinGym(
    agent: Awaited<ReturnType<typeof loginAgent>>,
    gymId = defaultGymId,
    portalPassword = PORTAL_PASSWORD,
  ) {
    const response = await agent
      .post('/api/me/join-gym')
      .send({ gymId, portalPassword })
      .expect(200);
    return response;
  }

  async function registerAndJoin(input: {
    email: string;
    firstName?: string;
    lastName?: string;
    password?: string;
    dni?: string;
    phone?: string;
    gymId?: number;
    portalPassword?: string;
  }) {
    const password = input.password ?? MEMBER_PASSWORD;
    await registerMember({
      email: input.email,
      password,
      firstName: input.firstName ?? 'Socio',
      lastName: input.lastName ?? 'Prueba',
      dni: input.dni,
      phone: input.phone,
    });
    const agent = await loginAgent(input.email, password);
    await joinGym(agent, input.gymId ?? defaultGymId, input.portalPassword ?? PORTAL_PASSWORD);
    return agent;
  }

  describe('autenticación', () => {
    it('expone el estado de salud sin autenticación', async () => {
      const response = await request(app).get('/api/health').expect(200);
      expect(response.body.ok).toBe(true);
    });

    it('rechaza endpoints protegidos sin sesión', async () => {
      await request(app).get('/api/members').expect(401);
      await request(app).get('/api/dashboard').expect(401);
      await request(app).get('/api/plans').expect(401);
    });

    it('rechaza un login sin email', async () => {
      await request(app)
        .post('/api/auth/login')
        .send({ password: OWNER_PASSWORD })
        .expect(400);
    });

    it('rechaza una contraseña incorrecta', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: 'incorrecta' })
        .expect(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });

    it('inicia sesión y devuelve los datos del gimnasio', async () => {
      const agent = await loginAgent();
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body).toMatchObject({
        authenticated: true,
        gymName: 'Gimnasio Test',
        user: { email: OWNER_EMAIL, role: 'admin' },
      });
    });

    it('bloquea escrituras con un origen no permitido', async () => {
      const agent = await loginAgent();
      const response = await agent
        .post('/api/members')
        .set('Origin', 'https://sitio-malicioso.example')
        .send({ firstName: 'Eva', lastName: 'Mala' })
        .expect(403);
      expect(response.body.error.code).toBe('CSRF');
    });
  });

  describe('verificación de dispositivo nuevo', () => {
    const memberEmail = `verificacion-socio-${stamp}@example.com`;
    const memberPassword = 'clave-socio-123';

    beforeAll(async () => {
      const agent = await loginAgent();
      await agent
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
      await registerAndJoin({
        email: memberEmail,
        password: memberPassword,
        firstName: 'Socio',
        lastName: 'Verificación',
      });
    });

    it('no pide verificación a los socios', async () => {
      const agent = request.agent(app);
      const response = await agent
        .post('/api/auth/login')
        .send({ email: memberEmail, password: memberPassword })
        .expect(200);
      expect(response.body.verificationRequired).toBeUndefined();
      await agent.get('/api/auth/me').expect(200);
    });

    it('pide verificación a admin y super_admin antes de crear la sesión', async () => {
      const adminAgent = request.agent(app);
      const admin = await adminAgent
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      expect(admin.body.verificationRequired).toBe(true);
      await adminAgent.get('/api/auth/me').expect(401);

      const superLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'super@plataforma.com', password: 'clave-super-admin' })
        .expect(200);
      expect(superLogin.body.verificationRequired).toBe(true);
    });

    it('confía el navegador que pidió el login, aunque el correo se abra en otro', async () => {
      // Navegador donde el admin pide el ingreso.
      const agent = request.agent(app);
      await agent
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      await agent.get('/api/auth/me').expect(401);

      // Aún sin confirmar, el pending existe: la PWA puede retomar la espera tras recargar.
      const waiting = await agent.get('/api/auth/login/pending').expect(200);
      expect(waiting.body).toMatchObject({ verified: false, pending: true });

      const sent = verificationEmails.filter((item) => item.to === OWNER_EMAIL).at(-1)!;
      expect(sent.verifyUrl).toContain('/verificar-ingreso?token=');
      const token = new URL(sent.verifyUrl).searchParams.get('token')!;

      // El enlace se confirma en otro navegador (por ejemplo, la app de Gmail).
      const mailAgent = request.agent(app);
      const confirmed = await mailAgent
        .post('/api/auth/login/verify')
        .send({ token })
        .expect(200);
      expect(confirmed.body.ok).toBe(true);
      const mailCookies = (confirmed.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
      expect(mailCookies.join(';')).not.toContain('gym_device');
      await mailAgent.get('/api/auth/me').expect(401);
      const mailPending = await mailAgent.get('/api/auth/login/pending').expect(200);
      expect(mailPending.body).toMatchObject({ verified: false, pending: false });

      // El navegador que pidió el login reclama la sesión y la confianza.
      const pending = await agent.get('/api/auth/login/pending').expect(200);
      expect(pending.body).toMatchObject({ verified: true, pending: false });
      const cookies = pending.headers['set-cookie'] as unknown as string[];
      expect(cookies.join(';')).toContain('gym_device');
      await agent.get('/api/auth/me').expect(200);

      await request(app).post('/api/auth/login/verify').send({ token }).expect(400);
    });

    it('el correo apunta al dominio donde se pidió el ingreso', async () => {
      await request(app)
        .post('/api/auth/login')
        .set('Host', 'gim-mvp-kla6.vercel.app')
        .set('X-Forwarded-Proto', 'https')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);

      const sent = verificationEmails.filter((item) => item.to === OWNER_EMAIL).at(-1)!;
      expect(sent.verifyUrl).toMatch(
        /^https:\/\/gim-mvp-kla6\.vercel\.app\/verificar-ingreso\?token=/,
      );
    });

    it('rechaza un token inválido', async () => {
      await request(app)
        .post('/api/auth/login/verify')
        .send({ token: 'token-invalido-de-prueba-con-longitud-suficiente' })
        .expect(400);
    });

    it('reutiliza el dispositivo confiable en sesiones nuevas y tras logout', async () => {
      const agent = await loginAgent();
      const before = verificationEmails.length;

      // Otra sesión (browser distinto) sin cookie de dispositivo sigue pidiendo verificación.
      const other = request.agent(app);
      const otherLogin = await other
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      expect(otherLogin.body.verificationRequired).toBe(true);
      expect(verificationEmails.length).toBe(before + 1);

      // El mismo dispositivo autenticado reutiliza la confianza.
      const again = await agent
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      expect(again.body.verificationRequired).toBeUndefined();

      await agent.post('/api/auth/logout').expect(200);
      const afterLogout = await agent
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      expect(afterLogout.body.verificationRequired).toBeUndefined();
      expect(verificationEmails.length).toBe(before + 1);
    });

    it('audita la verificación y ante fallo de entrega no bloquea el acceso', async () => {
      const db = await import('../src/server/infra/db/index');
      const owner = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE lower(email) = lower($1)',
        [OWNER_EMAIL],
      );

      const verified = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'auth.login_verified' AND entity_id = $1`,
        [owner!.id],
      );
      expect(verified?.count ?? 0).toBeGreaterThanOrEqual(1);

      const emailModule = await import('../src/server/infra/email');
      vi.mocked(emailModule.sendLoginVerificationEmail).mockResolvedValueOnce({
        ok: false,
        reason: 'rejected',
      });
      const agent = request.agent(app);
      const res = await agent
        .post('/api/auth/login')
        .send({ email: OWNER_EMAIL, password: OWNER_PASSWORD })
        .expect(200);
      expect(res.body.verificationRequired).toBeFalsy();
      await agent.get('/api/auth/me').expect(200);
      const failed = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'auth.login_verification_delivery_failed' AND entity_id = $1`,
        [owner!.id],
      );
      expect(failed?.count ?? 0).toBeGreaterThanOrEqual(1);
    });

    it('revoca el dispositivo cuando se resetea la contraseña', async () => {
      const db = await import('../src/server/infra/db/index');
      const gym = await db.queryOne<{ id: number }>("SELECT id FROM gyms WHERE slug = 'default'");
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const email = `dispositivo-admin-${stamp}@example.com`;
      const created = await superAgent
        .post('/api/general/admins')
        .send({ email, password: 'clave-admin-123', gymId: gym!.id })
        .expect(201);
      const adminId = created.body.admin.id as number;

      const agent = await loginAgent(email, 'clave-admin-123');
      await agent.get('/api/auth/me').expect(200);
      await superAgent
        .patch(`/api/general/admins/${adminId}`)
        .send({ password: 'nueva-clave-123' })
        .expect(200);

      const relogin = await agent
        .post('/api/auth/login')
        .send({ email, password: 'nueva-clave-123' })
        .expect(200);
      expect(relogin.body.verificationRequired).toBe(true);
    });
  });

  describe('flujo de socios, cuotas y rutinas', () => {
    it('crea un socio con datos de salud', async () => {
      const agent = await loginAgent();
      const response = await agent
        .post('/api/members')
        .send({
          firstName: 'Ana',
          lastName: 'Pérez',
          dni: `ANA-${stamp}`,
          birthDate: '1990-04-12',
          phone: '11 5555-5555',
          health: {
            conditions: ['knee_pain'],
            injuries: 'Molestia en rodilla derecha',
            medicalClearance: true,
            consentSigned: true,
          },
        })
        .expect(201);

      expect(response.body.member).toMatchObject({
        firstName: 'Ana',
        lastName: 'Pérez',
        status: 'active',
      });
      expect(response.body.member.health.conditions).toEqual(['knee_pain']);
    });

    it('exporta y borra los datos de salud sin tocar cuotas ni rutinas', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({
          firstName: 'Carla',
          lastName: 'Ruiz',
          health: {
            conditions: ['knee_pain'],
            injuries: 'Molestia en rodilla',
            consentSigned: true,
          },
        })
        .expect(201);
      const memberId = created.body.member.id as number;

      expect(created.body.member.health).toMatchObject({
        consentVersion: expect.any(String),
        consentSignedAt: expect.any(String),
      });

      const plans = await agent.get('/api/plans').expect(200);
      const plan = plans.body.plans.find(
        (item: { daysPerWeek: number }) => item.daysPerWeek === 3,
      );
      await agent
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: plan.id, startsOn: '2026-11-01', endsOn: '2026-12-01' })
        .expect(201);

      const exported = await agent.get(`/api/members/${memberId}/health/export`).expect(200);
      expect(exported.headers['content-disposition']).toContain('attachment');
      expect(exported.body.health).toMatchObject({
        conditions: ['knee_pain'],
        injuries: 'Molestia en rodilla',
      });
      expect(exported.body.health.consentVersion).toBeTruthy();

      await agent.delete(`/api/members/${memberId}/health`).expect(200);
      const detail = await agent.get(`/api/members/${memberId}`).expect(200);
      expect(detail.body.member.health).toBeNull();
      expect(detail.body.memberships).toHaveLength(1);
    });

    it('registra una cuota y refleja el plan en el panel', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Bruno', lastName: 'Gómez' })
        .expect(201);
      const memberId = created.body.member.id as number;

      const plans = await agent.get('/api/plans').expect(200);
      const plan = plans.body.plans.find(
        (item: { daysPerWeek: number }) => item.daysPerWeek === 3,
      );
      expect(plan).toBeTruthy();

      const response = await agent
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: plan.id, startsOn: '2026-11-01', endsOn: '2026-12-01' })
        .expect(201);

      expect(response.body.member.currentMembership).toMatchObject({
        planId: plan.id,
        planName: plan.name,
        priceCents: plan.priceCents,
      });

      const dashboard = await agent.get('/api/dashboard').expect(200);
      expect(dashboard.body.totalMembers).toBeGreaterThanOrEqual(1);
    });

    it('valida el rango de fechas de la cuota', async () => {
      const agent = await loginAgent();
      const response = await agent
        .post('/api/members/999999/memberships')
        .send({ planId: 1, startsOn: '2026-12-01', endsOn: '2026-11-01' })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('registra pases por día con vencimiento al día siguiente, cobro automático y sin rutina', async () => {
      const agent = await loginAgent();
      const plans = await agent.get('/api/plans').expect(200);
      const dayPlan = (plans.body.plans as Array<{ id: number; priceCents: number; daysPerWeek: number }>).find(
        (item) => item.daysPerWeek === 1,
      );
      expect(dayPlan).toBeTruthy();

      // Pase rápido para un socio nuevo por DNI.
      const quick = await agent
        .post('/api/members/quick-day-pass')
        .send({ firstName: 'Pase', lastName: 'Rápido', dni: `PASE-${stamp}`, date: '2026-12-10' })
        .expect(201);
      expect(quick.body.memberships[0]).toMatchObject({
        planId: dayPlan!.id,
        priceCents: dayPlan!.priceCents,
        startsOn: '2026-12-10',
        endsOn: '2026-12-11',
      });
      expect(quick.body.routines).toHaveLength(0);

      // Pase por día sobre un socio existente: un solo paso, sin rutina.
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Pase', lastName: 'Existente', dni: `PASE2-${stamp}` })
        .expect(201);
      const memberId = created.body.member.id as number;
      const dayPass = await agent
        .post(`/api/members/${memberId}/day-pass`)
        .send({ date: '2026-12-10', notes: 'Pago en efectivo' })
        .expect(201);
      expect(dayPass.body.memberships[0]).toMatchObject({
        planId: dayPlan!.id,
        priceCents: dayPlan!.priceCents,
        startsOn: '2026-12-10',
        endsOn: '2026-12-11',
        notes: 'Pago en efectivo',
      });
      expect(dayPass.body.routines).toHaveLength(0);

      // Aunque el cliente mande otra fecha de fin, el plan de 1 día vence al día siguiente.
      const viaForm = await agent
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: dayPlan!.id, startsOn: '2026-12-12', endsOn: '2026-12-30' })
        .expect(201);
      const forced = viaForm.body.memberships.find(
        (item: { startsOn: string }) => item.startsOn === '2026-12-12',
      );
      expect(forced).toMatchObject({ endsOn: '2026-12-13' });
    });

    it('previsualiza, guarda y regenera una rutina', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Carla', lastName: 'Ruiz' })
        .expect(201);
      const memberId = created.body.member.id as number;

      const input = {
        goal: 'muscle_gain',
        level: 'intermediate',
        daysPerWeek: 4,
        sessionMinutes: 75,
        equipment: ['bodyweight', 'dumbbells', 'machines', 'bench', 'bands'],
        sport: 'football',
        footballSeason: 'pre_season',
        age: 24,
        conditions: [],
        injuries: '',
        medicalClearance: true,
        parq: [],
        notes: '',
      };

      const preview = await agent
        .post(`/api/members/${memberId}/routines/preview`)
        .send(input)
        .expect(200);
      expect(preview.body.plan.days).toHaveLength(4);
      expect(typeof preview.body.seed).toBe('number');

      const saved = await agent
        .post(`/api/members/${memberId}/routines`)
        .send({ input: { ...input, seed: preview.body.seed }, plan: preview.body.plan })
        .expect(201);
      const routineId = saved.body.routine.id as number;
      expect(saved.body.routine.version).toBe(1);

      const pdf = await agent.get(`/api/routines/${routineId}/pdf`).expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');

      const regenerated = await agent
        .post(`/api/routines/${routineId}/regenerate`)
        .send({})
        .expect(201);
      expect(regenerated.body.routine.version).toBe(2);
    });

    it('rechaza rutinas con señales de alarma', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Diego', lastName: 'Sosa' })
        .expect(201);
      const memberId = created.body.member.id as number;

      const response = await agent
        .post(`/api/members/${memberId}/routines/preview`)
        .send({
          goal: 'general_health',
          level: 'beginner',
          daysPerWeek: 3,
          sessionMinutes: 60,
          equipment: ['bodyweight'],
          conditions: ['chest_pain'],
          medicalClearance: false,
        })
        .expect(422);
      expect(response.body.error.code).toBe('ROUTINE_SAFETY');
    });

    it('rechaza generar rutinas en plan basic', async () => {
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const slug = `basic-rutina-${stamp}`;
      const gymRes = await superAgent
        .post('/api/general/gyms')
        .send({ name: `Gym Basic Rutina ${stamp}`, slug, plan: 'basic', status: 'active' })
        .expect(201);
      const adminEmail = `admin-basic-rutina-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: adminEmail, password: 'clave-admin-123', gymId: gymRes.body.gym.id })
        .expect(201);

      const basicAdmin = await loginAgent(adminEmail, 'clave-admin-123');
      const created = await basicAdmin
        .post('/api/members')
        .send({ firstName: 'Plan', lastName: 'Basic' })
        .expect(201);
      const response = await basicAdmin
        .post(`/api/members/${created.body.member.id}/routines/preview`)
        .send({
          goal: 'general_health',
          level: 'beginner',
          daysPerWeek: 3,
          sessionMinutes: 60,
          equipment: ['bodyweight'],
          conditions: [],
          medicalClearance: true,
        })
        .expect(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('archiva un socio sin borrar su historial', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Elena', lastName: 'Díaz' })
        .expect(201);
      const memberId = created.body.member.id as number;

      await agent.post(`/api/members/${memberId}/archive`).expect(200);
      const detail = await agent.get(`/api/members/${memberId}`).expect(200);
      expect(detail.body.member.status).toBe('archived');
    });
  });

  describe('importación y exportación de datos', () => {
    it('previsualiza, importa socios y detecta duplicados', async () => {
      const agent = await loginAgent();
      const stamp = Date.now();
      const content =
        'nombre,apellido,dni,email,plan,cuota_inicio,cuota_fin\n' +
        `Ana,Import${stamp},${stamp},import-${stamp}@example.com,Plan 3 días,01/12/2026,01/01/2027\n` +
        `SinApellido,,${stamp}1,sin-${stamp}@example.com,,,\n`;

      const preview = await agent
        .post('/api/data/import/members')
        .send({ content, dryRun: true })
        .expect(200);
      expect(preview.body).toMatchObject({
        dryRun: true,
        totalRows: 2,
        validRows: 1,
        invalidRows: 1,
        duplicateRows: 0,
        importedRows: 0,
      });

      const before = await agent.get(`/api/members?q=${stamp}`).expect(200);
      expect(before.body.members).toHaveLength(0);

      const applied = await agent
        .post('/api/data/import/members')
        .send({ content, dryRun: false })
        .expect(200);
      expect(applied.body).toMatchObject({ dryRun: false, importedRows: 1, validRows: 1 });

      const list = await agent.get(`/api/members?q=${stamp}`).expect(200);
      expect(list.body.members).toHaveLength(1);
      const memberId = list.body.members[0].id as number;
      const detail = await agent.get(`/api/members/${memberId}`).expect(200);
      expect(detail.body.memberships).toHaveLength(1);
      expect(detail.body.member.health).toBeNull();

      const again = await agent
        .post('/api/data/import/members')
        .send({ content, dryRun: true })
        .expect(200);
      expect(again.body).toMatchObject({ validRows: 0, invalidRows: 1, duplicateRows: 1 });
    });

    it('exporta socios, cuotas, rutinas y eventos sin datos de salud', async () => {
      const agent = await loginAgent();
      const stamp = Date.now();
      const created = await agent
        .post('/api/members')
        .send({
          firstName: 'Export',
          lastName: `Test${stamp}`,
          dni: `${stamp}9`,
          health: { conditions: ['knee_pain'], injuries: 'Dato sensible' },
        })
        .expect(201);
      const memberId = created.body.member.id as number;

      const membersCsv = await agent.get('/api/data/export/members?format=csv').expect(200);
      expect(membersCsv.headers['content-type']).toContain('text/csv');
      expect(membersCsv.text).toContain('"nombre"');
      expect(membersCsv.text).not.toContain('condiciones');
      expect(membersCsv.text).not.toContain('Dato sensible');

      const membersJson = await agent.get('/api/data/export/members?format=json').expect(200);
      const exported = membersJson.body.find((member: { id: number }) => member.id === memberId);
      expect(exported).toBeTruthy();
      expect(exported).not.toHaveProperty('health');

      for (const entity of ['memberships', 'routines', 'events']) {
        const response = await agent.get(`/api/data/export/${entity}?format=json`).expect(200);
        expect(Array.isArray(response.body)).toBe(true);
      }

      await agent.get('/api/data/export/members?format=xml').expect(400);
      await agent.get('/api/data/export/nope?format=csv').expect(400);
    });
  });

  describe('cuentas de socio y admin general', () => {
    const memberEmail = `socio-${stamp}@example.com`;
    const lockEmail = `bloqueo-${stamp}@example.com`;
    const newAdminEmail = `admin-${stamp}@example.com`;

    it('el admin configura la contraseña de alta del portal', async () => {
      const agent = await loginAgent();
      const response = await agent
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
      expect(response.body).toMatchObject({ slug: 'default', enabled: true, hasPassword: true });
    });

    it('rechaza habilitar portal en plan basic', async () => {
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const slug = `basic-${stamp}`;
      const gymRes = await superAgent
        .post('/api/general/gyms')
        .send({ name: `Gym Basic ${stamp}`, slug, plan: 'basic', status: 'active' })
        .expect(201);
      const adminEmail = `admin-basic-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: adminEmail, password: 'clave-admin-123', gymId: gymRes.body.gym.id })
        .expect(201);

      const basicAdmin = await loginAgent(adminEmail, 'clave-admin-123');
      const response = await basicAdmin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(400);
      expect(response.body.error.message).toContain('plan Basic');
    });

    it('el socio crea su cuenta y se une al gimnasio con su contraseña', async () => {
      await registerMember({
        email: memberEmail,
        firstName: 'Sofía',
        lastName: 'López',
        dni: `SOC-${stamp}`,
      });
      const agent = await loginAgent(memberEmail, 'clave-socio-123');
      const before = await agent.get('/api/auth/me').expect(200);
      expect(before.body.user).toMatchObject({ role: 'member', gymId: null, memberId: null });

      const gyms = await agent.get('/api/me/gyms').expect(200);
      expect(gyms.body.gyms.some((gym: { id: number }) => gym.id === defaultGymId)).toBe(true);

      await joinGym(agent);
      const after = await agent.get('/api/auth/me').expect(200);
      expect(after.body.user).toMatchObject({ role: 'member', gymId: defaultGymId });
      expect(after.body.user.memberId).toBeTruthy();
    });

    it('rechaza el registro incompleto y la unión con datos inválidos', async () => {
      await request(app)
        .post('/api/auth/register')
        .send({
          lastName: 'Sin',
          email: `incompleto-${stamp}@example.com`,
          password: 'clave-socio-123',
        })
        .expect(400);

      const email = `union-invalida-${stamp}@example.com`;
      await registerMember({ email, firstName: 'Nadie', lastName: 'Nadie' });
      const agent = await loginAgent(email, 'clave-socio-123');

      await agent
        .post('/api/me/join-gym')
        .send({ gymId: defaultGymId, portalPassword: 'incorrecta' })
        .expect(401);
      await agent
        .post('/api/me/join-gym')
        .send({ gymId: 9_999_999, portalPassword: PORTAL_PASSWORD })
        .expect(404);
      await agent
        .post('/api/me/join-gym')
        .send({ gymId: 0, portalPassword: PORTAL_PASSWORD })
        .expect(400);

      await joinGym(agent);
      const repeat = await agent
        .post('/api/me/join-gym')
        .send({ gymId: defaultGymId, portalPassword: PORTAL_PASSWORD })
        .expect(409);
      expect(repeat.body.error.code).toBe('CONFLICT');
    });

    it('el socio ve sus datos y no accede a rutas de admin', async () => {
      const agent = await loginAgent(memberEmail, 'clave-socio-123');
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.user).toMatchObject({ role: 'member', email: memberEmail });

      const profile = await agent.get('/api/me/profile').expect(200);
      expect(profile.body.profile.firstName).toBe('Sofía');

      const routines = await agent.get('/api/me/routines').expect(200);
      expect(Array.isArray(routines.body.routines)).toBe(true);

      await agent.get('/api/members').expect(403);
      await agent.get('/api/gym/portal').expect(403);
      await agent.get('/api/general/gyms').expect(403);
    });

    it('el super_admin crea un gim-admin y no ve datos de socios', async () => {
      const agent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.user).toMatchObject({ role: 'super_admin', gymId: null });

      const gyms = await agent.get('/api/general/gyms').expect(200);
      const gym = gyms.body.gyms.find(
        (item: { slug: string }) => item.slug === 'default',
      );
      expect(gym).toBeTruthy();

      await agent.get('/api/members').expect(403);

      await agent
        .post('/api/general/admins')
        .send({ email: newAdminEmail, password: 'clave-admin-123', gymId: gym.id })
        .expect(201);

      const admins = await agent.get('/api/general/admins').expect(200);
      expect(
        admins.body.admins.some((item: { email: string }) => item.email === newAdminEmail),
      ).toBe(true);

      // El admin recién creado puede entrar al panel de su gimnasio.
      const newAdmin = await loginAgent(newAdminEmail, 'clave-admin-123');
      await newAdmin.get('/api/members').expect(200);
    });

    it('super_admin gestiona gimnasios, admins y suspensiones', async () => {
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const adminAgent = await loginAgent();

      const slug = `gym-${stamp}`;
      const createdGym = await superAgent
        .post('/api/general/gyms')
        .send({ name: `Gym ${stamp}`, slug, plan: 'basic', status: 'active' })
        .expect(201);
      const gymId = createdGym.body.gym.id as number;
      expect(createdGym.body.gym).toMatchObject({ slug, status: 'active' });

      await superAgent
        .patch(`/api/general/gyms/${gymId}`)
        .send({ contactName: 'Dueño', monthlyPriceCents: 50000 })
        .expect(200);

      const gymAdminEmail = `gadmin-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: gymAdminEmail, password: 'clave-admin-123', gymId })
        .expect(201);
      const admins = await superAgent.get('/api/general/admins').expect(200);
      const gymAdmin = admins.body.admins.find((a: { email: string }) => a.email === gymAdminEmail);
      expect(gymAdmin).toBeTruthy();

      const gymAdminAgent = await loginAgent(gymAdminEmail, 'clave-admin-123');
      await gymAdminAgent.get('/api/members').expect(200);

      // Reset de contraseña de admin: sesión vieja cae y entra con la nueva.
      await superAgent
        .patch(`/api/general/admins/${gymAdmin.id}`)
        .send({ password: 'nueva-clave-123' })
        .expect(200);
      await gymAdminAgent.get('/api/members').expect(401);
      await loginAgent(gymAdminEmail, 'nueva-clave-123');

      // Deshabilitar admin.
      await superAgent
        .patch(`/api/general/admins/${gymAdmin.id}`)
        .send({ status: 'disabled' })
        .expect(200);
      await request(app)
        .post('/api/auth/login')
        .send({ email: gymAdminEmail, password: 'nueva-clave-123' })
        .expect(401);
      await superAgent
        .patch(`/api/general/admins/${gymAdmin.id}`)
        .send({ status: 'active' })
        .expect(200);
      const reactivated = await loginAgent(gymAdminEmail, 'nueva-clave-123');
      await reactivated.get('/api/members').expect(200);

      // Pagos de suscripción (solo estado, sin datos de socios).
      const db = await import('../src/server/infra/db/index');
      const payment = await superAgent
        .post(`/api/general/gyms/${gymId}/payments`)
        .send({ periodStart: '2026-12-01', periodEnd: '2027-01-01', amountCents: 50000, method: 'transfer' })
        .expect(201);
      expect(payment.body.payment.amount_cents ?? payment.body.payment.amountCents).toBe(50000);
      const payments = await superAgent.get(`/api/general/gyms/${gymId}/payments`).expect(200);
      expect(payments.body.payments.length).toBeGreaterThanOrEqual(1);

      // Revisión de cobros manual con auditoría.
      const run = await superAgent.post('/api/general/billing/run').expect(200);
      expect(run.body.evaluated).toBeGreaterThanOrEqual(1);
      const runAudit = await db.queryOne<{ action: string }>(
        `SELECT action FROM audit_logs WHERE action = 'gym.billing_run' ORDER BY id DESC LIMIT 1`,
      );
      expect(runAudit?.action).toBe('gym.billing_run');

      // Conciliación B6: editar y anular un pago recalcula paid_until.
      const paymentId = payment.body.payment.id as number;
      await superAgent
        .patch(`/api/general/gyms/${gymId}/payments/${paymentId}`)
        .send({ periodStart: '2026-12-01', periodEnd: '2027-02-01', amountCents: 60000, method: 'transfer' })
        .expect(200);
      const edited = await superAgent.get(`/api/general/gyms/${gymId}/payments`).expect(200);
      const editedPayment = edited.body.payments.find((p: { id: number }) => p.id === paymentId);
      expect(editedPayment.period_end).toBe('2027-02-01');
      await superAgent
        .post(`/api/general/gyms/${gymId}/payments/${paymentId}/void`)
        .send({ reason: 'Pago duplicado' })
        .expect(200);
      const afterVoid = await superAgent.get(`/api/general/gyms/${gymId}/payments`).expect(200);
      const voidedPayment = afterVoid.body.payments.find((p: { id: number }) => p.id === paymentId);
      expect(voidedPayment.voided_at).toBeTruthy();
      expect(voidedPayment.void_reason).toBe('Pago duplicado');
      await superAgent
        .post(`/api/general/gyms/${gymId}/payments/${paymentId}/void`)
        .send({ reason: 'Otra vez' })
        .expect(409);

      // Suspender gimnasio: corta sesiones y bloquea login de sus admins.
      await superAgent.patch(`/api/general/gyms/${gymId}/status`).send({ status: 'suspended' }).expect(200);
      await reactivated.get('/api/members').expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email: gymAdminEmail, password: 'nueva-clave-123' })
        .expect(401);

      // Reactivar.
      await superAgent.patch(`/api/general/gyms/${gymId}/status`).send({ status: 'active' }).expect(200);
      await loginAgent(gymAdminEmail, 'nueva-clave-123');

      // super_admin no llega a datos de socios.
      await superAgent.get('/api/members').expect(403);
      await superAgent.get('/api/dashboard').expect(403);
      // Admin tampoco llega a general.
      await adminAgent.get('/api/general/gyms').expect(403);
    });

    it('aísla las cuentas entre dos gimnasios y vincula la ficha precargada', async () => {
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const slugB = `alta-b-${stamp}`;
      const gymBRes = await superAgent
        .post('/api/general/gyms')
        .send({ name: `Gimnasio B ${stamp}`, slug: slugB, plan: 'premium', status: 'active' })
        .expect(201);
      const gymBId = gymBRes.body.gym.id as number;

      const adminBEmail = `admin-b-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: adminBEmail, password: 'clave-admin-123', gymId: gymBId })
        .expect(201);

      const adminA = await loginAgent();
      const adminB = await loginAgent(adminBEmail, 'clave-admin-123');
      const portalB = await adminB
        .put('/api/gym/portal')
        .send({ enabled: true, password: 'portal-gym-b-123' })
        .expect(200);
      expect(portalB.body.slug).toBe(slugB);

      const dniB = `MT-B-${stamp}`;
      const preMemberB = await adminB
        .post('/api/members')
        .send({ firstName: 'Bruno', lastName: 'GimnasioB', dni: dniB })
        .expect(201);

      const emailA = `socio-a-${stamp}@example.com`;
      const emailB = `socio-b-${stamp}@example.com`;

      await registerAndJoin({
        email: emailA,
        firstName: 'Alicia',
        lastName: 'GimnasioA',
        dni: `MT-A-${stamp}`,
      });

      await registerAndJoin({
        email: emailB,
        firstName: 'Otro',
        lastName: 'Nombre',
        dni: dniB,
        gymId: gymBId,
        portalPassword: 'portal-gym-b-123',
      });

      const memberA = await loginAgent(emailA, 'clave-socio-123');
      const meA = await memberA.get('/api/auth/me').expect(200);
      expect(meA.body.gymName).toBe('Gimnasio Test');

      const memberB = await loginAgent(emailB, 'clave-socio-123');
      const meB = await memberB.get('/api/auth/me').expect(200);
      expect(meB.body.gymName).toBe(`Gimnasio B ${stamp}`);
      const profileB = await memberB.get('/api/me/profile').expect(200);
      expect(profileB.body.profile.firstName).toBe('Bruno');

      const listA = await adminA.get(`/api/members?q=${encodeURIComponent(dniB)}`).expect(200);
      expect(listA.body.members).toHaveLength(0);

      const listB = await adminB.get(`/api/members?q=${encodeURIComponent(dniB)}`).expect(200);
      expect(listB.body.members).toHaveLength(1);
      expect(listB.body.members[0].id).toBe(preMemberB.body.member.id);
    });

    it('bloquea la cuenta tras varios intentos fallidos', async () => {
      await registerMember({
        email: lockEmail,
        firstName: 'Bloqueo',
        lastName: 'Prueba',
      });

      for (let attempt = 0; attempt < 4; attempt += 1) {
        await request(app)
          .post('/api/auth/login')
          .send({ email: lockEmail, password: 'incorrecta' })
          .expect(401);
      }

      const locked = await request(app)
        .post('/api/auth/login')
        .send({ email: lockEmail, password: 'incorrecta' })
        .expect(429);
      expect(locked.body.error.code).toBe('RATE_LIMITED');

      // Aun con la contraseña correcta sigue bloqueada.
      await request(app)
        .post('/api/auth/login')
        .send({ email: lockEmail, password: 'clave-socio-123' })
        .expect(429);
    });
  });

  describe('rate limit compartido', () => {
    it('dos instancias comparten el contador', async () => {
      const { PostgresRateLimitStore } = await import('../src/server/infra/rate-limit-store');
      const instanceA = new PostgresRateLimitStore('shared-test');
      const instanceB = new PostgresRateLimitStore('shared-test');
      instanceA.init({ windowMs: 60_000 });
      instanceB.init({ windowMs: 60_000 });
      const key = `ip-${Date.now()}`;

      expect((await instanceA.increment(key)).totalHits).toBe(1);
      expect((await instanceB.increment(key)).totalHits).toBe(2);
      expect((await instanceA.get(key))?.totalHits).toBe(2);

      await instanceB.resetKey(key);
      expect(await instanceA.get(key)).toBeUndefined();
    });
  });

  describe('ciclo de vida de la cuenta', () => {
    const password = 'clave-socio-123';

    beforeAll(async () => {
      const agent = await loginAgent();
      await agent
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
    });

    async function registerSocio(email: string, extra: Record<string, string> = {}) {
      const accountPassword = extra.password ?? password;
      await registerMember({
        email,
        password: accountPassword,
        firstName: extra.firstName ?? 'Cuenta',
        lastName: extra.lastName ?? 'Prueba',
        ...(extra.dni !== undefined ? { dni: extra.dni } : {}),
        ...(extra.phone !== undefined ? { phone: extra.phone } : {}),
      });
      const memberAgent = await loginAgent(email, accountPassword);
      await joinGym(memberAgent);
      return memberAgent;
    }

    async function findAccount(email: string) {
      const agent = await loginAgent();
      const list = await agent.get('/api/gym/users').expect(200);
      const account = list.body.users.find((item: { email: string }) => item.email === email);
      expect(account).toBeTruthy();
      return { agent, account };
    }

    it('vincula el alta con un socio ya cargado sin duplicarlo', async () => {
      const admin = await loginAgent();
      const email = `vinculo-${stamp}@example.com`;
      const dni = `VINC-${stamp}`;

      const created = await admin
        .post('/api/members')
        .send({ firstName: 'Valeria', lastName: 'Original', email, dni })
        .expect(201);
      const memberId = created.body.member.id as number;

      await registerSocio(email, { firstName: 'Otra', lastName: 'Persona', dni });

      const found = await admin.get(`/api/members?q=${encodeURIComponent(dni)}`).expect(200);
      expect(found.body.members).toHaveLength(1);
      expect(found.body.members[0].id).toBe(memberId);

      const account = await findAccount(email);
      expect(account.account.memberId).toBe(memberId);

      const memberAgent = await loginAgent(email, password);
      const profile = await memberAgent.get('/api/me/profile').expect(200);
      expect(profile.body.profile.firstName).toBe('Valeria');

      const duplicate = await request(app)
        .post('/api/auth/register')
        .send({
          firstName: 'Otra',
          lastName: 'Persona',
          email,
          password,
          dni,
        })
        .expect(409);
      expect(duplicate.body.error.code).toBe('CONFLICT');
    });

    it('deshabilita una cuenta y corta su sesión', async () => {
      const email = `deshabilito-${stamp}@example.com`;
      await registerSocio(email);
      const memberAgent = await loginAgent(email, password);

      const { agent: admin, account } = await findAccount(email);
      await admin
        .patch(`/api/gym/users/${account.id}`)
        .send({ status: 'disabled' })
        .expect(200);

      await memberAgent.get('/api/me/profile').expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email, password })
        .expect(401);

      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'user.disabled' AND entity_id = $1`,
        [account.id],
      );
      expect(audit?.count ?? 0).toBeGreaterThanOrEqual(1);

      await admin
        .patch(`/api/gym/users/${account.id}`)
        .send({ status: 'active' })
        .expect(200);
      await request(app).post('/api/auth/login').send({ email, password }).expect(200);
    });

    it('recupera la contraseña con un token de un solo uso', async () => {
      const email = `reset-${stamp}@example.com`;
      await registerSocio(email);
      const memberAgent = await loginAgent(email, password);

      // El endpoint público responde igual exista o no la cuenta.
      await request(app)
        .post('/api/auth/password-reset')
        .send({ email })
        .expect(200);
      await request(app)
        .post('/api/auth/password-reset')
        .send({ email: `nadie-${stamp}@example.com` })
        .expect(200);

      const db = await import('../src/server/infra/db/index');
      const user = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE lower(email) = lower($1)',
        [email],
      );
      expect(user).toBeTruthy();

      const token = `token-reset-${stamp}-suficientemente-largo`;
      const tokenHash = createHash('sha256').update(token).digest('hex');
      await db.execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [user!.id, tokenHash],
      );

      const newPassword = 'nueva-clave-456';
      await request(app)
        .post('/api/auth/password-reset/confirm')
        .send({ token, password: newPassword })
        .expect(200);

      await memberAgent.get('/api/auth/me').expect(401);
      await request(app).post('/api/auth/login').send({ email, password }).expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email, password: newPassword })
        .expect(200);

      // Un token usado no se puede reutilizar.
      await request(app)
        .post('/api/auth/password-reset/confirm')
        .send({ token, password: 'otra-clave-789' })
        .expect(400);

      const expired = `token-vencido-${stamp}-suficientemente-largo`;
      await db.execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() - interval '1 minute')`,
        [user!.id, createHash('sha256').update(expired).digest('hex')],
      );
      await request(app)
        .post('/api/auth/password-reset/confirm')
        .send({ token: expired, password: 'otra-clave-789' })
        .expect(400);
    });

    it('no reenvía el correo de reseteo dentro del cooldown por cuenta', async () => {
      const email = `cooldown-${stamp}@example.com`;
      await registerSocio(email);

      await request(app).post('/api/auth/password-reset').send({ email }).expect(200);

      const db = await import('../src/server/infra/db/index');
      const user = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE lower(email) = lower($1)',
        [email],
      );
      expect(user).toBeTruthy();

      const activeTokens = () =>
        db.queryOne<{ count: number }>(
          `SELECT count(*)::int AS count FROM password_reset_tokens
           WHERE user_id = $1 AND used_at IS NULL`,
          [user!.id],
        );

      const before = await activeTokens();
      await request(app).post('/api/auth/password-reset').send({ email }).expect(200);
      const after = await activeTokens();

      expect(before?.count).toBe(1);
      expect(after?.count).toBe(1);
    });

    it('registra los rebotes de Brevo en auditoría sin exponer el email', async () => {
      const email = `rebote-${stamp}@example.com`;
      await registerSocio(email);

      const db = await import('../src/server/infra/db/index');
      const user = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE lower(email) = lower($1)',
        [email],
      );
      expect(user).toBeTruthy();

      const token = process.env.BREVO_WEBHOOK_TOKEN ?? 'test-webhook-token-de-prueba';

      await request(app)
        .post('/api/webhooks/brevo')
        .send({ event: 'hard_bounce', email, reason: 'mailbox full' })
        .expect(401);

      await request(app)
        .post('/api/webhooks/brevo')
        .set('Authorization', `Bearer ${token}`)
        .send({ event: 'hard_bounce', email, reason: 'mailbox full' })
        .expect(200);

      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'email.delivery_failed' AND entity_id = $1`,
        [user!.id],
      );
      expect(audit?.count).toBe(1);
    });

    it('fuerza el cambio de contraseña y bloquea el panel hasta hacerlo', async () => {
      const email = `forzado-${stamp}@example.com`;
      await registerSocio(email);
      const memberAgent = await loginAgent(email, password);
      await memberAgent.get('/api/me/profile').expect(200);

      const { agent: admin, account } = await findAccount(email);
      await admin
        .patch(`/api/gym/users/${account.id}`)
        .send({ mustChangePassword: true })
        .expect(200);

      // Forzar el cambio corta la sesión abierta.
      await memberAgent.get('/api/me/profile').expect(401);

      // Al volver a entrar, el panel queda bloqueado hasta cambiarla.
      const forcedAgent = await loginAgent(email, password);
      const blocked = await forcedAgent.get('/api/me/profile').expect(403);
      expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

      const newPassword = 'clave-forzada-789';
      await forcedAgent
        .post('/api/auth/password')
        .send({ currentPassword: password, newPassword })
        .expect(200);

      await forcedAgent.get('/api/me/profile').expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email, password: newPassword })
        .expect(200);
    });
  });

  describe('cuenta de socio independiente: elegir, cambiar de gimnasio y eliminar', () => {
    const password = 'clave-socio-123';
    const portalBPassword = `portal-b-${stamp}`;
    let gymBId: number;
    let gymBName: string;
    let admin: Awaited<ReturnType<typeof loginAgent>>;
    let adminB: Awaited<ReturnType<typeof loginAgent>>;

    async function createMembership(
      gymAdmin: Awaited<ReturnType<typeof loginAgent>>,
      memberId: number,
      startsOn: string,
      endsOn: string,
    ) {
      const plans = await gymAdmin.get('/api/plans').expect(200);
      const plan = (plans.body.plans as Array<{ id: number; daysPerWeek: number }>).find(
        (item) => item.daysPerWeek === 3,
      );
      await gymAdmin
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: plan!.id, startsOn, endsOn })
        .expect(201);
    }

    beforeAll(async () => {
      admin = await loginAgent();
      await admin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);

      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      gymBName = `Gimnasio B ${stamp}`;
      const gymB = await superAgent
        .post('/api/general/gyms')
        .send({
          name: gymBName,
          slug: `cambio-b-${stamp}`,
          plan: 'premium',
          status: 'active',
        })
        .expect(201);
      gymBId = gymB.body.gym.id as number;

      const adminBEmail = `admin-cambio-b-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: adminBEmail, password: 'clave-admin-123', gymId: gymBId })
        .expect(201);
      adminB = await loginAgent(adminBEmail, 'clave-admin-123');
      await adminB
        .put('/api/gym/portal')
        .send({ enabled: true, password: portalBPassword })
        .expect(200);
    });

    it('registra la cuenta sin gimnasio, edita su perfil y lista gimnasios habilitados', async () => {
      const email = `sin-gym-${stamp}@example.com`;
      const dni = `SIN-${stamp}`;
      await registerMember({ email, firstName: 'Sin', lastName: 'Gimnasio', dni });
      const agent = await loginAgent(email, password);

      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.user).toMatchObject({ role: 'member', gymId: null, memberId: null });

      const profile = await agent.get('/api/me/profile').expect(200);
      expect(profile.body.profile).toMatchObject({
        firstName: 'Sin',
        lastName: 'Gimnasio',
        email,
        dni,
      });

      const updated = await agent
        .patch('/api/me/profile')
        .send({ firstName: 'Editado', lastName: 'SinGym', dni, phone: '1100112233' })
        .expect(200);
      expect(updated.body.profile).toMatchObject({
        firstName: 'Editado',
        lastName: 'SinGym',
        phone: '1100112233',
      });

      const gyms = await agent.get('/api/me/gyms').expect(200);
      const ids = gyms.body.gyms.map((gym: { id: number }) => gym.id);
      expect(ids).toContain(defaultGymId);
      expect(ids).toContain(gymBId);
    });

    it('excluye del picker y de la unión gimnasios sin portal, vencidos o suspendidos', async () => {
      const email = `filtro-${stamp}@example.com`;
      await registerMember({ email, firstName: 'Filtro', lastName: 'Gym' });
      const agent = await loginAgent(email, password);

      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const basicGym = await superAgent
        .post('/api/general/gyms')
        .send({
          name: `Gimnasio Basic ${stamp}`,
          slug: `basic-filtro-${stamp}`,
          plan: 'basic',
          status: 'active',
        })
        .expect(201);
      const basicGymId = basicGym.body.gym.id as number;

      const gym = await superAgent
        .post('/api/general/gyms')
        .send({
          name: `Gimnasio Filtro ${stamp}`,
          slug: `filtro-${stamp}`,
          plan: 'premium',
          status: 'active',
        })
        .expect(201);
      const gymId = gym.body.gym.id as number;
      const adminEmail = `admin-filtro-${stamp}@example.com`;
      await superAgent
        .post('/api/general/admins')
        .send({ email: adminEmail, password: 'clave-admin-123', gymId })
        .expect(201);
      const gymAdmin = await loginAgent(adminEmail, 'clave-admin-123');
      await gymAdmin
        .put('/api/gym/portal')
        .send({ enabled: true, password: portalBPassword })
        .expect(200);

      let gyms = await agent.get('/api/me/gyms').expect(200);
      let ids = gyms.body.gyms.map((item: { id: number }) => item.id);
      expect(ids).toContain(gymId);
      expect(ids).not.toContain(basicGymId);

      // Licencia vencida (más allá de los días de gracia).
      const db = await import('../src/server/infra/db/index');
      await db.execute(
        "UPDATE gyms SET monthly_price_cents = 50000, paid_until = current_date - 60, grace_days = 5 WHERE id = $1",
        [gymId],
      );
      gyms = await agent.get('/api/me/gyms').expect(200);
      ids = gyms.body.gyms.map((item: { id: number }) => item.id);
      expect(ids).not.toContain(gymId);
      const overdue = await agent
        .post('/api/me/join-gym')
        .send({ gymId, portalPassword: portalBPassword })
        .expect(401);
      expect(overdue.body.error.code).toBe('UNAUTHORIZED');

      // Gimnasio suspendido.
      await db.execute("UPDATE gyms SET status = 'suspended' WHERE id = $1", [gymId]);
      gyms = await agent.get('/api/me/gyms').expect(200);
      ids = gyms.body.gyms.map((item: { id: number }) => item.id);
      expect(ids).not.toContain(gymId);
      await agent
        .post('/api/me/join-gym')
        .send({ gymId, portalPassword: portalBPassword })
        .expect(401);
    });

    it('vincula y reactiva fichas existentes por email o DNI sin duplicarlas', async () => {
      const db = await import('../src/server/infra/db/index');

      const email = `vinculo-email-${stamp}@example.com`;
      const dni = `VEMAIL-${stamp}`;
      const createdByEmail = await admin
        .post('/api/members')
        .send({ firstName: 'Valeria', lastName: 'Original', email, dni })
        .expect(201);
      const memberEmailId = createdByEmail.body.member.id as number;
      await db.execute("UPDATE members SET status = 'archived' WHERE id = $1", [memberEmailId]);

      await registerMember({ email, firstName: 'Otra', lastName: 'Persona', dni });
      const agentEmail = await loginAgent(email, password);
      await joinGym(agentEmail);

      const linkedByEmail = await agentEmail.get('/api/auth/me').expect(200);
      expect(linkedByEmail.body.user).toMatchObject({
        gymId: defaultGymId,
        memberId: memberEmailId,
      });
      const profileEmail = await agentEmail.get('/api/me/profile').expect(200);
      expect(profileEmail.body.profile.firstName).toBe('Valeria');
      const reactivated = await db.queryOne<{ status: string }>(
        'SELECT status FROM members WHERE id = $1',
        [memberEmailId],
      );
      expect(reactivated?.status).toBe('active');
      const foundEmail = await admin.get(`/api/members?q=${encodeURIComponent(dni)}`).expect(200);
      expect(
        foundEmail.body.members.filter((member: { id: number }) => member.id === memberEmailId),
      ).toHaveLength(1);

      const joinedAudit = await db.queryOne<{ metadata: unknown }>(
        `SELECT metadata FROM audit_logs
         WHERE action = 'member.joined_gym' AND entity_id = $1
         ORDER BY id DESC LIMIT 1`,
        [memberEmailId],
      );
      expect(joinedAudit?.metadata).toMatchObject({ reactivated: true });

      const dni2 = `VDNI-${stamp}`;
      const memberDni = await admin
        .post('/api/members')
        .send({
          firstName: 'Bruno',
          lastName: 'PorDni',
          email: `ficha-dni-${stamp}@example.com`,
          dni: dni2,
        })
        .expect(201);
      const memberDniId = memberDni.body.member.id as number;

      const email2 = `vinculo-dni-${stamp}@example.com`;
      await registerMember({ email: email2, firstName: 'Bruno', lastName: 'Cuenta', dni: dni2 });
      const agentDni = await loginAgent(email2, password);
      await joinGym(agentDni);
      const linkedByDni = await agentDni.get('/api/auth/me').expect(200);
      expect(linkedByDni.body.user).toMatchObject({
        gymId: defaultGymId,
        memberId: memberDniId,
      });
      const foundDni = await admin.get(`/api/members?q=${encodeURIComponent(dni2)}`).expect(200);
      expect(foundDni.body.members).toHaveLength(1);
      expect(foundDni.body.members[0].id).toBe(memberDniId);
    });

    it('rechaza la unión si hay fichas ambiguas o la ficha ya tiene cuenta', async () => {
      const db = await import('../src/server/infra/db/index');
      const emailAmb = `ambiguo-${stamp}@example.com`;
      await admin
        .post('/api/members')
        .send({
          firstName: 'Uno',
          lastName: 'Ambiguo',
          email: emailAmb,
          dni: `AMB1-${stamp}`,
        })
        .expect(201);
      await db.execute(
        `INSERT INTO members (gym_id, first_name, last_name, email, dni)
         VALUES ($1, 'Dos', 'Ambiguo', $2, $3)`,
        [defaultGymId, emailAmb, `AMB2-${stamp}`],
      );
      await registerMember({ email: emailAmb, firstName: 'Ambiguo', lastName: 'Cuenta' });
      const agentAmb = await loginAgent(emailAmb, password);
      const ambiguous = await agentAmb
        .post('/api/me/join-gym')
        .send({ gymId: defaultGymId, portalPassword: PORTAL_PASSWORD })
        .expect(409);
      expect(ambiguous.body.error.code).toBe('CONFLICT');
      expect(ambiguous.body.error.message).toContain('más de un socio');

      const dniTaken = `TAKEN-${stamp}`;
      await admin
        .post('/api/members')
        .send({ firstName: 'Ficha', lastName: 'Tomada', dni: dniTaken })
        .expect(201);
      await registerAndJoin({
        email: `dueno-ficha-${stamp}@example.com`,
        firstName: 'Dueño',
        lastName: 'Ficha',
        dni: dniTaken,
      });
      await registerMember({
        email: `otro-ficha-${stamp}@example.com`,
        firstName: 'Otro',
        lastName: 'Ficha',
        dni: dniTaken,
      });
      const agentTaken = await loginAgent(`otro-ficha-${stamp}@example.com`, password);
      const taken = await agentTaken
        .post('/api/me/join-gym')
        .send({ gymId: defaultGymId, portalPassword: PORTAL_PASSWORD })
        .expect(409);
      expect(taken.body.error.code).toBe('CONFLICT');
      expect(taken.body.error.message).toContain('ya tiene una cuenta');
    });

    it('permite salir sin cuota ni rutinas registradas (unión accidental)', async () => {
      const email = `baja-libre-${stamp}@example.com`;
      const agent = await registerAndJoin({
        email,
        firstName: 'Libre',
        lastName: 'Socio',
        dni: `LIBRE-${stamp}`,
      });
      const me = await agent.get('/api/auth/me').expect(200);
      const memberId = me.body.user.memberId as number;
      const userId = me.body.user.id as number;

      // Sin cuota ni rutinas registradas, la baja es libre.
      const left = await agent.post('/api/me/leave-gym').expect(200);
      expect(left.body).toEqual({ ok: true });

      const after = await agent.get('/api/auth/me').expect(200);
      expect(after.body.user).toMatchObject({ gymId: null, memberId: null });

      const db = await import('../src/server/infra/db/index');
      const memberRow = await db.queryOne<{ status: string }>(
        'SELECT status FROM members WHERE id = $1',
        [memberId],
      );
      expect(memberRow?.status).toBe('archived');
      const userRow = await db.queryOne<{ gym_id: number | null; member_id: number | null }>(
        'SELECT gym_id, member_id FROM users WHERE id = $1',
        [userId],
      );
      expect(userRow).toEqual({ gym_id: null, member_id: null });

      // Puede volver a entrar al mismo gimnasio reactivando la ficha archivada.
      await joinGym(agent);
      const rejoined = await agent.get('/api/auth/me').expect(200);
      expect(rejoined.body.user).toMatchObject({ gymId: defaultGymId, memberId });
    });

    it('exige cuota vigente para la baja si ya hay rutinas o cuotas registradas', async () => {
      const email = `baja-${stamp}@example.com`;
      const agent = await registerAndJoin({
        email,
        firstName: 'Baja',
        lastName: 'Socio',
        dni: `BAJA-${stamp}`,
      });
      const me = await agent.get('/api/auth/me').expect(200);
      const memberId = me.body.user.memberId as number;
      const userId = me.body.user.id as number;
      const db = await import('../src/server/infra/db/index');

      // Con una rutina registrada (aunque no haya cuota) ya no es baja libre.
      await db.execute(
        `INSERT INTO routines (gym_id, member_id, version, rules_version, input, plan)
         VALUES ($1, $2, 1, 'test', '{}'::jsonb, '{"summary":{"goalLabel":"Test","daysPerWeek":3}}'::jsonb)`,
        [defaultGymId, memberId],
      );
      const withRoutine = await agent.post('/api/me/leave-gym').expect(409);
      expect(withRoutine.body.error.code).toBe('CONFLICT');

      // Cuota vencida tampoco habilita la baja.
      await createMembership(admin, memberId, '2020-01-01', '2020-02-01');
      await agent.post('/api/me/leave-gym').expect(409);

      // Cuota vigente pero anulada tampoco.
      await createMembership(admin, memberId, '2020-01-01', '2099-12-31');
      const detail = await admin.get(`/api/members/${memberId}`).expect(200);
      const current = detail.body.memberships.find(
        (item: { status: string; endsOn: string }) =>
          item.status === 'active' && item.endsOn === '2099-12-31',
      );
      expect(current).toBeTruthy();
      await admin
        .post(`/api/members/${memberId}/memberships/${current.id}/void`)
        .send({ reason: 'Prueba de baja' })
        .expect(200);
      await agent.post('/api/me/leave-gym').expect(409);

      // Con una cuota vigente no anulada, la baja procede.
      await createMembership(admin, memberId, '2020-01-01', '2099-12-31');
      const left = await agent.post('/api/me/leave-gym').expect(200);
      expect(left.body).toEqual({ ok: true });

      // La sesión sigue viva y la cuenta queda sin gimnasio.
      const after = await agent.get('/api/auth/me').expect(200);
      expect(after.body.user).toMatchObject({ gymId: null, memberId: null });
      const gyms = await agent.get('/api/me/gyms').expect(200);
      expect(gyms.body.gyms.map((gym: { id: number }) => gym.id)).toContain(defaultGymId);

      const memberRow = await db.queryOne<{ status: string }>(
        'SELECT status FROM members WHERE id = $1',
        [memberId],
      );
      expect(memberRow?.status).toBe('archived');
      const userRow = await db.queryOne<{ gym_id: number | null; member_id: number | null }>(
        'SELECT gym_id, member_id FROM users WHERE id = $1',
        [userId],
      );
      expect(userRow).toEqual({ gym_id: null, member_id: null });
      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'member.left_gym' AND entity_id = $1`,
        [memberId],
      );
      expect(audit?.count).toBeGreaterThanOrEqual(1);
    });

    it('cambia de gimnasio tras la baja y luego elimina la cuenta conservando historial', async () => {
      const email = `cambio-${stamp}@example.com`;
      const dni = `CAMBIO-${stamp}`;
      const agent = await registerAndJoin({
        email,
        firstName: 'Cambio',
        lastName: 'Socio',
        dni,
      });
      const me = await agent.get('/api/auth/me').expect(200);
      const userId = me.body.user.id as number;
      const firstMemberId = me.body.user.memberId as number;

      // Aún dentro del gimnasio no puede eliminar la cuenta.
      await agent.delete('/api/me/account').send({ password }).expect(409);

      // Baja del gimnasio actual con cuota vigente.
      await createMembership(admin, firstMemberId, '2020-01-01', '2099-12-31');
      await agent.post('/api/me/leave-gym').expect(200);

      // El picker sigue ofreciendo el otro gimnasio y se une a él.
      const gyms = await agent.get('/api/me/gyms').expect(200);
      expect(gyms.body.gyms.map((gym: { id: number }) => gym.id)).toContain(gymBId);
      await joinGym(agent, gymBId, portalBPassword);

      const inB = await agent.get('/api/auth/me').expect(200);
      expect(inB.body.user).toMatchObject({ gymId: gymBId });
      expect(inB.body.gymName).toBe(gymBName);
      const secondMemberId = inB.body.user.memberId as number;

      // Conserva la ficha archivada en el gimnasio anterior.
      const db = await import('../src/server/infra/db/index');
      const firstRow = await db.queryOne<{ status: string; gym_id: number }>(
        'SELECT status, gym_id FROM members WHERE id = $1',
        [firstMemberId],
      );
      expect(firstRow).toEqual({ status: 'archived', gym_id: defaultGymId });

      // Necesita baja también del segundo gimnasio antes de eliminar la cuenta.
      await agent.delete('/api/me/account').send({ password }).expect(409);

      await createMembership(adminB, secondMemberId, '2020-01-01', '2099-12-31');
      await agent.post('/api/me/leave-gym').expect(200);

      // Token de reseteo y dispositivo confiable para comprobar el borrado en cascada.
      await db.execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [userId, createHash('sha256').update(`delete-token-${stamp}`).digest('hex')],
      );
      await db.execute(
        `INSERT INTO trusted_devices (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [userId, createHash('sha256').update(`delete-device-${stamp}`).digest('hex')],
      );

      // Contraseña incorrecta no borra nada.
      await agent.delete('/api/me/account').send({ password: 'incorrecta-123' }).expect(401);
      await agent.get('/api/auth/me').expect(200);

      // Contraseña correcta: borra la cuenta y su auth.
      await agent.delete('/api/me/account').send({ password }).expect(200);
      await agent.get('/api/auth/me').expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email, password })
        .expect(401);

      const remainingUser = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE id = $1',
        [userId],
      );
      expect(remainingUser).toBeUndefined();
      const counts = await db.queryOne<{
        sessions: number;
        tokens: number;
        devices: number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM sessions WHERE user_id = $1) AS sessions,
           (SELECT count(*)::int FROM password_reset_tokens WHERE user_id = $1) AS tokens,
           (SELECT count(*)::int FROM trusted_devices WHERE user_id = $1) AS devices`,
        [userId],
      );
      expect(counts).toEqual({ sessions: 0, tokens: 0, devices: 0 });

      // La ficha y el historial del segundo gimnasio quedan archivados.
      const secondRow = await db.queryOne<{ status: string }>(
        'SELECT status FROM members WHERE id = $1',
        [secondMemberId],
      );
      expect(secondRow?.status).toBe('archived');
      const history = await db.queryOne<{ count: number }>(
        'SELECT count(*)::int AS count FROM memberships WHERE member_id = $1 AND gym_id = $2',
        [secondMemberId, gymBId],
      );
      expect(history?.count).toBeGreaterThanOrEqual(1);

      const deletedAudit = await db.queryOne<{ actor_id: number | null; metadata: unknown }>(
        `SELECT actor_id, metadata FROM audit_logs
         WHERE action = 'account.deleted' AND entity_id = $1`,
        [userId],
      );
      expect(deletedAudit?.actor_id).toBeNull();
      expect(JSON.stringify(deletedAudit?.metadata)).not.toContain(password);
    });
  });

  describe('registro de entrenamiento', () => {
    const memberPassword = 'clave-socio-123';
    const emailA = `entreno-a-${stamp}@example.com`;
    const emailB = `entreno-b-${stamp}@example.com`;
    const performedOn = '2026-06-15';
    const from = '2026-06-01';
    const to = '2026-06-30';
    let routineA: { id: number; version: number; days: number };

    beforeAll(async () => {
      const admin = await loginAgent();
      await admin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
    });

    async function createMemberWithRoutine(email: string, dni: string, firstName: string) {
      const admin = await loginAgent();
      const created = await admin
        .post('/api/members')
        .send({ firstName, lastName: 'Entreno', email, dni })
        .expect(201);
      const memberId = created.body.member.id as number;
      const input = {
        goal: 'general_health',
        level: 'beginner',
        daysPerWeek: 3,
        sessionMinutes: 60,
        equipment: ['bodyweight', 'dumbbells', 'machines', 'bench', 'bands'],
        sport: 'none',
        conditions: [],
        injuries: '',
        medicalClearance: true,
        parq: [],
        notes: '',
      };
      const preview = await admin
        .post(`/api/members/${memberId}/routines/preview`)
        .send(input)
        .expect(200);
      const saved = await admin
        .post(`/api/members/${memberId}/routines`)
        .send({ input: { ...input, seed: preview.body.seed }, plan: preview.body.plan })
        .expect(201);
      return {
        memberId,
        routine: {
          id: saved.body.routine.id as number,
          version: saved.body.routine.version as number,
          days: preview.body.plan.days.length as number,
        },
      };
    }

    async function registerAndLogin(email: string, dni: string, firstName: string) {
      return registerAndJoin({
        email,
        password: memberPassword,
        firstName,
        lastName: 'Entreno',
        dni,
      });
    }

    it('registra una sesión, la lista y evita duplicados', async () => {
      const { routine } = await createMemberWithRoutine(
        emailA,
        `ENT-A-${stamp}`,
        'Entreno A',
      );
      routineA = routine;
      const agent = await registerAndLogin(emailA, `ENT-A-${stamp}`, 'Entreno A');

      const created = await agent
        .post('/api/me/training')
        .send({ routineId: routineA.id, dayIndex: 0, performedOn })
        .expect(201);
      const logId = created.body.log.id as number;
      expect(created.body.log).toMatchObject({
        routineId: routineA.id,
        routineVersion: routineA.version,
        performedOn,
        dayIndex: 0,
      });

      // Marcar la misma sesión otra vez no duplica.
      const again = await agent
        .post('/api/me/training')
        .send({ routineId: routineA.id, dayIndex: 0, performedOn })
        .expect(201);
      expect(again.body.log.id).toBe(logId);

      const list = await agent.get(`/api/me/training?from=${from}&to=${to}`).expect(200);
      expect(list.body.logs).toHaveLength(1);
      expect(list.body.logs[0].id).toBe(logId);

      // Un día que la rutina no tiene se rechaza.
      await agent
        .post('/api/me/training')
        .send({ routineId: routineA.id, dayIndex: 6, performedOn })
        .expect(400);

      // Rango invertido: error de validación.
      await agent.get(`/api/me/training?from=${to}&to=${from}`).expect(400);
    });

    it('aísla los registros entre socios', async () => {
      const { routine: routineB } = await createMemberWithRoutine(
        emailB,
        `ENT-B-${stamp}`,
        'Entreno B',
      );
      const agentB = await registerAndLogin(emailB, `ENT-B-${stamp}`, 'Entreno B');

      // No puede registrar contra la rutina de otro socio.
      await agentB
        .post('/api/me/training')
        .send({ routineId: routineA.id, dayIndex: 0, performedOn })
        .expect(404);

      // Solo ve sus propios registros (ninguno).
      const listB = await agentB.get(`/api/me/training?from=${from}&to=${to}`).expect(200);
      expect(listB.body.logs).toHaveLength(0);

      // El socio A sigue viendo el suyo y B no puede borrarlo.
      const agentA = await loginAgent(emailA, memberPassword);
      const listA = await agentA.get(`/api/me/training?from=${from}&to=${to}`).expect(200);
      const logId = listA.body.logs[0].id as number;
      await agentB.delete(`/api/me/training/${logId}`).expect(404);

      // El dueño puede deshacer y el registro desaparece.
      await agentA.delete(`/api/me/training/${logId}`).expect(204);
      const after = await agentA.get(`/api/me/training?from=${from}&to=${to}`).expect(200);
      expect(after.body.logs).toHaveLength(0);
      await agentA.delete(`/api/me/training/${logId}`).expect(404);

      expect(routineB.days).toBeGreaterThan(0);
    });
  });

  describe('eventos e inscripciones', () => {
    const memberPassword = 'clave-socio-123';
    const future = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

    beforeAll(async () => {
      const admin = await loginAgent();
      await admin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
    });

    async function registerAndLogin(email: string, firstName: string) {
      return registerAndJoin({
        email,
        password: memberPassword,
        firstName,
        lastName: 'Evento',
      });
    }

    async function createPublishedEvent(
      admin: Awaited<ReturnType<typeof loginAgent>>,
      overrides: Record<string, unknown> = {},
    ) {
      const created = await admin
        .post('/api/gym/events')
        .send({
          title: `Evento ${stamp}`,
          description: 'Actividad de prueba',
          eventAt: future(72),
          maxAttendees: null,
          ...overrides,
        })
        .expect(201);
      const eventId = created.body.event.id as number;
      await admin
        .patch(`/api/gym/events/${eventId}/status`)
        .send({ status: 'published' })
        .expect(200);
      return { eventId, created: created.body.event };
    }

    it('publica un evento y el socio se inscribe una sola vez con snapshot', async () => {
      const admin = await loginAgent();
      const email = `evento-a-${stamp}@example.com`;
      const member = await registerAndLogin(email, 'Socio Evento');

      const eventAt = future(72);
      const draft = await admin
        .post('/api/gym/events')
        .send({ title: 'Clase de prueba', description: 'Traé agua', eventAt, maxAttendees: 10 })
        .expect(201);
      const eventId = draft.body.event.id as number;
      expect(draft.body.event.status).toBe('draft');
      // Las ventanas se derivan de la fecha del evento.
      expect(
        Date.parse(eventAt) - Date.parse(draft.body.event.registrationClosesAt),
      ).toBe(3_600_000);
      expect(
        Date.parse(eventAt) - Date.parse(draft.body.event.cancellationDeadline),
      ).toBe(7_200_000);

      // Un borrador no se lista ni acepta inscripciones.
      const before = await member.get('/api/me/events').expect(200);
      expect(before.body.events.some((item: { id: number }) => item.id === eventId)).toBe(false);
      await member
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Evento', email, phone: '11 5555-5555' })
        .expect(409);

      // Transición inválida: de borrador a cerrado.
      await admin
        .patch(`/api/gym/events/${eventId}/status`)
        .send({ status: 'closed' })
        .expect(409);

      await admin
        .patch(`/api/gym/events/${eventId}/status`)
        .send({ status: 'published' })
        .expect(200);
      // Publicar dos veces no es una transición válida.
      await admin
        .patch(`/api/gym/events/${eventId}/status`)
        .send({ status: 'published' })
        .expect(409);

      const list = await member.get('/api/me/events').expect(200);
      const listed = list.body.events.find((item: { id: number }) => item.id === eventId);
      expect(listed).toBeTruthy();
      expect(listed.myInscription).toBeNull();

      // Regla heredada: teléfono inválido.
      await member
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Evento', email, phone: '123' })
        .expect(400);

      const inscription = await member
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({
          firstName: 'Nombre',
          lastName: 'Snapshot',
          email,
          phone: '11 5555-5555',
        })
        .expect(201);
      expect(inscription.body.inscription).toMatchObject({
        firstName: 'Nombre',
        lastName: 'Snapshot',
        email,
        phone: '11 5555-5555',
      });

      // Idempotencia: no se puede inscribir dos veces.
      await member
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Nombre', lastName: 'Snapshot', email, phone: '11 5555-5555' })
        .expect(409);

      const inscriptions = await admin
        .get(`/api/gym/events/${eventId}/inscriptions`)
        .expect(200);
      expect(inscriptions.body.inscriptions).toHaveLength(1);
      expect(inscriptions.body.inscriptions[0]).toMatchObject({
        firstName: 'Nombre',
        lastName: 'Snapshot',
        cancelledAt: null,
      });

      const afterInscription = await member.get('/api/me/events').expect(200);
      const mine = afterInscription.body.events.find(
        (item: { id: number }) => item.id === eventId,
      );
      expect(mine.myInscription.id).toBe(inscription.body.inscription.id);

      await member.delete(`/api/me/events/${eventId}/inscriptions`).expect(204);
      await member.delete(`/api/me/events/${eventId}/inscriptions`).expect(404);

      const afterCancel = await admin
        .get(`/api/gym/events/${eventId}/inscriptions`)
        .expect(200);
      expect(afterCancel.body.inscriptions[0].cancelledAt).toBeTruthy();

      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action IN ('event.inscription_created', 'event.inscription_cancelled')
           AND metadata->>'eventId' = $1`,
        [String(eventId)],
      );
      expect(audit?.count ?? 0).toBe(2);
    });

    it('respeta las ventanas de inscripción y cancelación', async () => {
      const admin = await loginAgent();
      const email = `evento-b-${stamp}@example.com`;
      const member = await registerAndLogin(email, 'Socio Ventana');
      const { eventId } = await createPublishedEvent(admin);
      const db = await import('../src/server/infra/db/index');

      await member
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Ventana', email, phone: '11 4444-4444' })
        .expect(201);

      // Simulamos que ya pasó el plazo de cancelación.
      await db.execute(
        `UPDATE events SET cancellation_deadline = now() - interval '1 minute' WHERE id = $1`,
        [eventId],
      );
      const cancelLate = await member
        .delete(`/api/me/events/${eventId}/inscriptions`)
        .expect(409);
      expect(cancelLate.body.error.code).toBe('CONFLICT');

      // Simulamos que ya cerró la inscripción en un evento distinto.
      const closed = await createPublishedEvent(admin);
      await db.execute(
        `UPDATE events SET registration_closes_at = now() - interval '1 minute' WHERE id = $1`,
        [closed.eventId],
      );
      await member
        .post(`/api/me/events/${closed.eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Ventana', email, phone: '11 4444-4444' })
        .expect(409);

      // No se puede publicar un evento con fecha pasada.
      const past = await admin
        .post('/api/gym/events')
        .send({
          title: 'Evento pasado',
          eventAt: new Date(Date.now() - 3_600_000).toISOString(),
        })
        .expect(201);
      await admin
        .patch(`/api/gym/events/${past.body.event.id}/status`)
        .send({ status: 'published' })
        .expect(400);
    });

    it('respeta el cupo y aísla las inscripciones entre socios', async () => {
      const admin = await loginAgent();
      const emailA = `evento-c-${stamp}@example.com`;
      const emailB = `evento-d-${stamp}@example.com`;
      const memberA = await registerAndLogin(emailA, 'Socio Cupo A');
      const memberB = await registerAndLogin(emailB, 'Socio Cupo B');

      const { eventId } = await createPublishedEvent(admin, { maxAttendees: 1 });

      await memberA
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Cupo A', email: emailA, phone: '11 3333-3333' })
        .expect(201);

      const full = await memberB
        .post(`/api/me/events/${eventId}/inscriptions`)
        .send({ firstName: 'Socio', lastName: 'Cupo B', email: emailB, phone: '11 2222-2222' })
        .expect(409);
      expect(full.body.error.code).toBe('CONFLICT');

      await admin.get(`/api/gym/events/${eventId}/inscriptions`).expect(200);
      const listB = await memberB.get('/api/me/events').expect(200);
      const eventForB = listB.body.events.find((item: { id: number }) => item.id === eventId);
      expect(eventForB.myInscription).toBeNull();

      // El socio B no tiene inscripción que cancelar.
      await memberB.delete(`/api/me/events/${eventId}/inscriptions`).expect(404);

      // El admin no puede usar los endpoints del socio.
      await admin.get('/api/me/events').expect(403);
      // El socio no puede administrar eventos.
      await memberA.get('/api/gym/events').expect(403);
    });
  });

  describe('auditoría', () => {
    it('lista logs de todos los gimnasios para super_admin y no para admin', async () => {
      const admin = await loginAgent();
      await admin.put('/api/gym/portal').send({ enabled: true, password: PORTAL_PASSWORD }).expect(200);
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');

      const response = await superAgent.get('/api/general/audit-logs?limit=10&offset=0').expect(200);
      expect(typeof response.body.total).toBe('number');
      expect(Array.isArray(response.body.items)).toBe(true);
      expect(response.body.limit).toBe(10);
      const beyond = await superAgent.get('/api/general/audit-logs?limit=10&offset=9999').expect(200);
      expect(beyond.body.items).toEqual([]);
      expect(beyond.body.total).toBe(response.body.total);
      const portalLog = response.body.items.find((item: { action: string }) => item.action === 'portal.updated');
      expect(portalLog).toBeTruthy();
      expect(portalLog.actorEmail).toBe(OWNER_EMAIL);
      expect(portalLog.gymId).toEqual(expect.any(Number));
      expect(portalLog.gymName).toBeTruthy();

      const filtered = await superAgent
        .get('/api/general/audit-logs?action=portal.updated&limit=5&offset=0')
        .expect(200);
      expect(filtered.body.items.length).toBeGreaterThan(0);
      expect(filtered.body.items.every((item: { action: string }) => item.action === 'portal.updated')).toBe(true);

      const byGym = await superAgent
        .get(`/api/general/audit-logs?gymId=${portalLog.gymId}&limit=50&offset=0`)
        .expect(200);
      expect(byGym.body.items.length).toBeGreaterThan(0);
      expect(byGym.body.items.every((item: { gymId: number }) => item.gymId === portalLog.gymId)).toBe(true);

      const actions = await superAgent
        .get(`/api/general/audit-logs/actions?gymId=${portalLog.gymId}`)
        .expect(200);
      expect(actions.body.actions).toContain('portal.updated');

      const actors = await superAgent.get('/api/general/audit-logs/actors').expect(200);
      expect(actors.body.actors.some((actor: { email: string }) => actor.email === OWNER_EMAIL)).toBe(true);

      // La auditoría es de plataforma: el admin del gimnasio ya no la ve.
      await admin.get('/api/general/audit-logs').expect(403);
      await admin.get('/api/gym/audit-logs').expect(404);

      const memberEmail = `audit-nope-${stamp}@example.com`;
      const member = request.agent(app);
      await registerMember({
        email: memberEmail,
        firstName: 'Audit',
        lastName: 'Nope',
      });
      const memberLogin = await member
        .post('/api/auth/login')
        .send({ email: memberEmail, password: 'clave-socio-123' })
        .expect(200);
      expect(memberLogin.body.verificationRequired).toBeUndefined();
      await joinGym(member);
      await member.get('/api/general/audit-logs').expect(403);
    });
  });

  describe('fusión de socios, anulación de cuotas, reset y recordatorios', () => {
    async function firstPlan(agent: Awaited<ReturnType<typeof loginAgent>>) {
      const plans = await agent.get('/api/plans').expect(200);
      return (plans.body.plans as Array<{ id: number; priceCents: number; daysPerWeek: number }>).find(
        (item) => item.daysPerWeek === 3,
      )!;
    }

    it('bloquea el alta duplicada y fusiona socios conservando cuotas', async () => {
      const agent = await loginAgent();
      const dni = `DUP-${stamp}`;
      const email = `dup-${stamp}@example.com`;
      const target = await agent
        .post('/api/members')
        .send({ firstName: 'Fusión', lastName: 'Destino', dni, email })
        .expect(201);
      const targetId = target.body.member.id as number;

      const conflict = await agent
        .post('/api/members')
        .send({
          firstName: 'Otro',
          lastName: 'Socio',
          dni: dni.toLowerCase(),
          email: `otro-${stamp}@example.com`,
        })
        .expect(409);
      expect(conflict.body.error.code).toBe('CONFLICT');

      // Duplicado preexistente (por ejemplo, importado antes del control).
      const db = await import('../src/server/infra/db/index');
      const source = await db.queryOne<{ id: number }>(
        `INSERT INTO members (gym_id, first_name, last_name, dni, email)
         SELECT gym_id, 'Fusión', 'Origen', $1, $2 FROM members WHERE id = $3
         RETURNING id`,
        [dni, `viejo-${stamp}@example.com`, targetId],
      );
      const plan = await firstPlan(agent);
      await db.execute(
        `INSERT INTO memberships (gym_id, member_id, plan_id, price_cents, starts_on, ends_on, status)
         SELECT gym_id, $1, $2, $3, '2026-01-01', '2026-02-01', 'expired'
         FROM members WHERE id = $1`,
        [source!.id, plan.id, plan.priceCents],
      );

      const duplicates = await agent.get(`/api/members/${targetId}/duplicates`).expect(200);
      expect(duplicates.body.members.map((item: { id: number }) => item.id)).toContain(
        source!.id,
      );

      const merged = await agent
        .post(`/api/members/${targetId}/merge`)
        .send({ sourceMemberId: source!.id })
        .expect(200);
      expect(merged.body.memberships).toHaveLength(1);

      const sourceRow = await db.queryOne<{ status: string }>(
        'SELECT status FROM members WHERE id = $1',
        [source!.id],
      );
      expect(sourceRow?.status).toBe('archived');

      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'member.merged' AND entity_id = $1`,
        [targetId],
      );
      expect(audit?.count).toBe(1);
    });

    it('anula una cuota sin borrarla y registra motivo y auditoría', async () => {
      const agent = await loginAgent();
      const created = await agent
        .post('/api/members')
        .send({ firstName: 'Anulación', lastName: 'Cuota', dni: `VOID-${stamp}` })
        .expect(201);
      const memberId = created.body.member.id as number;
      const plan = await firstPlan(agent);

      const withMembership = await agent
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: plan.id, startsOn: '2026-01-01', endsOn: '2026-02-01' })
        .expect(201);
      const membershipId = withMembership.body.memberships[0].id as number;
      expect(withMembership.body.member.currentMembership).not.toBeNull();

      const voided = await agent
        .post(`/api/members/${memberId}/memberships/${membershipId}/void`)
        .send({ reason: 'Cobro duplicado' })
        .expect(200);
      const cancelled = voided.body.memberships.find(
        (item: { id: number }) => item.id === membershipId,
      );
      expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Cobro duplicado' });
      expect(voided.body.member.currentMembership).toBeNull();

      const again = await agent
        .post(`/api/members/${memberId}/memberships/${membershipId}/void`)
        .send({ reason: 'Otra vez' })
        .expect(409);
      expect(again.body.error.code).toBe('CONFLICT');

      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_logs
         WHERE action = 'membership.cancelled' AND entity_id = $1`,
        [membershipId],
      );
      expect(audit?.count).toBe(1);
    });

    it('el admin resetea la contraseña, invalida sesiones y obliga el cambio', async () => {
      const email = `reset-admin-${stamp}@example.com`;
      await registerAndJoin({
        email,
        password: 'clave-vieja-123',
        firstName: 'Reset',
        lastName: 'Socio',
        dni: `RESET-${stamp}`,
      });

      const admin = await loginAgent();
      let account: { id: number } | undefined;
      let offset = 0;
      while (!account) {
        const list = await admin.get(`/api/gym/users?limit=100&offset=${offset}`).expect(200);
        account = list.body.users.find((item: { email: string }) => item.email === email);
        if (account || offset + 100 >= list.body.total) break;
        offset += 100;
      }
      expect(account).toBeTruthy();

      await admin
        .post(`/api/gym/users/${account!.id}/reset-password`)
        .send({ password: 'nueva-temporal-123' })
        .expect(200);

      const memberAgent = await loginAgent(email, 'nueva-temporal-123');
      const blocked = await memberAgent.get('/api/me/profile').expect(403);
      expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ metadata: unknown }>(
        `SELECT metadata FROM audit_logs
         WHERE action = 'user.password_reset' AND entity_id = $1`,
        [account!.id],
      );
      expect(audit).toBeTruthy();
      expect(JSON.stringify(audit?.metadata)).not.toContain('nueva-temporal-123');
    });

    it('guarda la frecuencia de recordatorios y el cron no repite el aviso del día', async () => {
      const admin = await loginAgent();
      const settings = await admin
        .put('/api/gym/reminders')
        .send({ enabled: true, daysBefore: 3 })
        .expect(200);
      expect(settings.body).toEqual({ enabled: true, daysBefore: 3 });

      const created = await admin
        .post('/api/members')
        .send({
          firstName: 'Recordatorio',
          lastName: 'Socio',
          email: `rem-${stamp}@example.com`,
          dni: `REM-${stamp}`,
        })
        .expect(201);
      const memberId = created.body.member.id as number;
      const plan = await firstPlan(admin);
      const withMembership = await admin
        .post(`/api/members/${memberId}/memberships`)
        .send({ planId: plan.id, startsOn: '2026-01-01', endsOn: '2026-02-01' })
        .expect(201);
      const membershipId = withMembership.body.memberships[0].id as number;

      const db = await import('../src/server/infra/db/index');
      await db.execute('UPDATE memberships SET ends_on = current_date + 3 WHERE id = $1', [
        membershipId,
      ]);

      // Sin proveedor de email configurado el envío se omite y no se audita.
      const run = await request(app).get('/api/cron/reminders').expect(200);
      expect(run.body.members.candidates).toBeGreaterThanOrEqual(1);
      expect(run.body.members.sent).toBe(0);
      expect(run.body.members.skipped).toBeGreaterThanOrEqual(1);

      await db.execute(
        `INSERT INTO audit_logs (actor_id, gym_id, action, entity_type, entity_id)
         SELECT null, gym_id, 'membership.reminder_sent', 'membership', $1
         FROM memberships WHERE id = $1`,
        [membershipId],
      );

      const again = await request(app).get('/api/cron/reminders').expect(200);
      expect(again.body.members.candidates).toBe(0);
    });
  });

  describe('datos de pago por transferencia', () => {
    const memberPassword = 'clave-socio-123';
    const memberEmail = `pagos-${stamp}@example.com`;
    const platformInfo = {
      alias: `plataforma-${stamp}`,
      cbu: '0000003100010000000001',
      holder: 'Plataforma Ejemplo',
      notes: 'Transferir y avisar por email',
    };
    const gymInfo = {
      alias: `gimnasio-${stamp}`,
      cbu: '0000003100010000000002',
      holder: 'Gimnasio Ejemplo',
      notes: 'Enviar comprobante al mostrador',
    };
    let memberAgent: Awaited<ReturnType<typeof loginAgent>>;

    beforeAll(async () => {
      const admin = await loginAgent();
      await admin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
      memberAgent = await registerAndJoin({
        email: memberEmail,
        password: memberPassword,
        firstName: 'Pago',
        lastName: 'Socio',
      });
    });

    it('guarda y lee los datos globales con auditoría', async () => {
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');
      const admin = await loginAgent();

      await admin.get('/api/general/payment-info').expect(403);
      const saved = await superAgent
        .put('/api/general/payment-info')
        .send(platformInfo)
        .expect(200);
      expect(saved.body).toEqual(platformInfo);

      const read = await superAgent.get('/api/general/payment-info').expect(200);
      expect(read.body).toEqual(platformInfo);

      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ count: number }>(
        "SELECT count(*)::int AS count FROM audit_logs WHERE action = 'platform.payment_info_updated'",
      );
      expect(audit?.count ?? 0).toBeGreaterThanOrEqual(1);
    });

    it('guarda los datos del gimnasio sin alterar los globales', async () => {
      const admin = await loginAgent();
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');

      const saved = await admin.put('/api/gym/payment-info').send(gymInfo).expect(200);
      expect(saved.body).toEqual(gymInfo);

      const gymRead = await admin.get('/api/gym/payment-info').expect(200);
      expect(gymRead.body).toEqual(gymInfo);

      const platformForAdmin = await admin.get('/api/gym/platform-payment-info').expect(200);
      expect(platformForAdmin.body).toEqual(platformInfo);

      const platformForSuper = await superAgent.get('/api/general/payment-info').expect(200);
      expect(platformForSuper.body).toEqual(platformInfo);

      const me = await admin.get('/api/auth/me').expect(200);
      const gymId = me.body.user.gymId as number;
      const db = await import('../src/server/infra/db/index');
      const audit = await db.queryOne<{ count: number }>(
        "SELECT count(*)::int AS count FROM audit_logs WHERE action = 'gym.payment_info_updated' AND gym_id = $1",
        [gymId],
      );
      expect(audit?.count ?? 0).toBeGreaterThanOrEqual(1);
    });

    it('muestra al socio los datos de su gimnasio, nunca los globales', async () => {
      const profile = await memberAgent.get('/api/me/profile').expect(200);
      expect(profile.body.profile.firstName).toBe('Pago');

      const info = await memberAgent.get('/api/me/payment-info').expect(200);
      expect(info.body).toEqual(gymInfo);

      await memberAgent.put('/api/gym/payment-info').send(gymInfo).expect(403);
      await memberAgent.get('/api/general/payment-info').expect(403);
    });

    it('rechaza datos de pago inválidos', async () => {
      const admin = await loginAgent();
      const superAgent = await loginAgent('super@plataforma.com', 'clave-super-admin');

      await admin
        .put('/api/gym/payment-info')
        .send({ ...gymInfo, cbu: 'x'.repeat(41) })
        .expect(400);
      await superAgent
        .put('/api/general/payment-info')
        .send({ ...platformInfo, alias: 'x'.repeat(81) })
        .expect(400);
      await superAgent.get('/api/gym/payment-info').expect(403);
    });
  });
  describe('paginación', () => {
    it('pagina socios con total, filtros y bordes', async () => {
      const admin = await loginAgent();
      for (const suffix of ['Uno', 'Dos', 'Tres']) {
        await admin
          .post('/api/members')
          .send({ firstName: 'Paginado', lastName: `${suffix} ${stamp}` })
          .expect(201);
      }

      const first = await admin
        .get(`/api/members?q=${stamp}&status=active&limit=2&offset=0`)
        .expect(200);
      expect(first.body.limit).toBe(2);
      expect(first.body.offset).toBe(0);
      expect(first.body.members).toHaveLength(2);
      expect(first.body.total).toBeGreaterThanOrEqual(3);

      const second = await admin
        .get(`/api/members?q=${stamp}&status=active&limit=2&offset=2`)
        .expect(200);
      expect(second.body.total).toBe(first.body.total);
      expect(second.body.members.length).toBeGreaterThanOrEqual(1);
      const firstIds = new Set(first.body.members.map((m: { id: number }) => m.id));
      expect(second.body.members.some((m: { id: number }) => firstIds.has(m.id))).toBe(false);

      const beyond = await admin
        .get(`/api/members?q=${stamp}&status=active&limit=2&offset=9999`)
        .expect(200);
      expect(beyond.body.members).toEqual([]);
      expect(beyond.body.total).toBe(first.body.total);

      const missing = await admin
        .get(`/api/members?q=${stamp}&status=active&membership=missing&limit=2&offset=0`)
        .expect(200);
      expect(missing.body.total).toBeGreaterThanOrEqual(3);

      await admin.get('/api/members?limit=0').expect(400);
      await admin.get('/api/members?limit=101').expect(400);
      await admin.get('/api/members?offset=-1').expect(400);
    });

    it('pagina eventos y cuentas con total y offset fuera de rango', async () => {
      const admin = await loginAgent();
      for (const suffix of ['A', 'B', 'C']) {
        await admin
          .post('/api/gym/events')
          .send({
            title: `Evento paginado ${suffix} ${stamp}`,
            eventAt: new Date(Date.now() + 86_400_000).toISOString(),
          })
          .expect(201);
      }

      const eventsFirst = await admin.get('/api/gym/events?limit=2&offset=0').expect(200);
      expect(eventsFirst.body.events).toHaveLength(2);
      expect(eventsFirst.body.total).toBeGreaterThanOrEqual(3);
      const eventsBeyond = await admin.get('/api/gym/events?limit=2&offset=9999').expect(200);
      expect(eventsBeyond.body.events).toEqual([]);
      expect(eventsBeyond.body.total).toBe(eventsFirst.body.total);
      await admin.get('/api/gym/events?limit=101').expect(400);

      const email = `pagina-${stamp}@example.com`;
      await admin
        .put('/api/gym/portal')
        .send({ enabled: true, password: PORTAL_PASSWORD })
        .expect(200);
      await registerAndJoin({
        email,
        password: 'clave-socio-123',
        firstName: 'Cuenta',
        lastName: `Paginada ${stamp}`,
      });

      const usersFirst = await admin.get('/api/gym/users?limit=1&offset=0').expect(200);
      expect(usersFirst.body.users).toHaveLength(1);
      expect(usersFirst.body.total).toBeGreaterThanOrEqual(1);
      const usersBeyond = await admin.get('/api/gym/users?limit=1&offset=9999').expect(200);
      expect(usersBeyond.body.users).toEqual([]);
      expect(usersBeyond.body.total).toBe(usersFirst.body.total);
      await admin.get('/api/gym/users?offset=-1').expect(400);
    });
  });

});
