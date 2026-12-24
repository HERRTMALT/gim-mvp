import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';

// Igual que en tests/api.test.ts: el token del correo de verificación solo
// existe en el enlace, así que interceptamos el envío para completar el login.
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
const SUPER_EMAIL = 'super@plataforma.com';
const SUPER_PASSWORD = 'clave-super-admin';
const MEMBER_PASSWORD = 'clave-socio-123';
const PORTAL_A_PASSWORD = 'portal-gym-a-123';
const PORTAL_B_PASSWORD = 'portal-gym-b-123';
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);
const describeSecurity = hasTestDatabase ? describe : describe.skip;

type Agent = ReturnType<typeof request.agent>;

describeSecurity('auditoría de seguridad (API + DB)', () => {
  let app: Express;
  let closeDb: () => Promise<void>;
  let db: typeof import('../src/server/infra/db/index');

  let superAgent: Agent;
  let adminA: Agent;
  let adminB: Agent;
  let gymAId: number;
  let gymBId: number;
  let memberAId: number;
  let memberBId: number;
  let routineBId: number;
  let userBId: number;

  const emailA = `sec-a-${stamp}@example.com`;
  const emailB = `sec-b-${stamp}@example.com`;
  const adminAEmail = `admin-sec-a-${stamp}@example.com`;
  const adminBEmail = `admin-sec-b-${stamp}@example.com`;
  const createdOnlyEmails: string[] = [];

  async function loginAgent(email: string, password: string): Promise<Agent> {
    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({ email, password }).expect(200);
    if (login.body.verificationRequired) {
      const normalized = email.trim().toLowerCase();
      const sent = verificationEmails.filter((item) => item.to === normalized).at(-1);
      expect(sent, `Falta el correo de verificación de ${normalized}`).toBeTruthy();
      const token = new URL(sent!.verifyUrl).searchParams.get('token');
      expect(token).toBeTruthy();
      await agent.post('/api/auth/login/verify').send({ token }).expect(200);
      const pending = await agent.get('/api/auth/login/pending').expect(200);
      expect(pending.body.verified).toBe(true);
    }
    return agent;
  }

  async function registerMember(email: string, firstName = 'Socio', lastName = 'Seguridad') {
    await request(app)
      .post('/api/auth/register')
      .send({ firstName, lastName, email, password: MEMBER_PASSWORD })
      .expect(201);
  }

  async function createGym(slugSuffix: string): Promise<number> {
    const response = await superAgent
      .post('/api/general/gyms')
      .send({
        name: `Gimnasio Seguridad ${slugSuffix} ${stamp}`,
        slug: `seg-${slugSuffix}-${stamp}`,
        plan: 'premium',
        status: 'active',
      })
      .expect(201);
    return response.body.gym.id as number;
  }

  beforeAll(async () => {
    const [{ createApp }, { runMigrations }, { seedDatabase }, dbModule] = await Promise.all([
      import('../src/server/app'),
      import('../src/server/infra/db/migrate'),
      import('../src/server/infra/db/seed'),
      import('../src/server/infra/db/index'),
    ]);
    db = dbModule;
    await runMigrations();
    await seedDatabase();
    app = createApp();
    closeDb = db.closeDb;

    superAgent = await loginAgent(SUPER_EMAIL, SUPER_PASSWORD);
    gymAId = await createGym('a');
    gymBId = await createGym('b');

    await superAgent
      .post('/api/general/admins')
      .send({ email: adminAEmail, password: 'clave-admin-123', gymId: gymAId })
      .expect(201);
    await superAgent
      .post('/api/general/admins')
      .send({ email: adminBEmail, password: 'clave-admin-123', gymId: gymBId })
      .expect(201);
    adminA = await loginAgent(adminAEmail, 'clave-admin-123');
    adminB = await loginAgent(adminBEmail, 'clave-admin-123');

    await adminA
      .put('/api/gym/portal')
      .send({ enabled: true, password: PORTAL_A_PASSWORD })
      .expect(200);
    await adminB
      .put('/api/gym/portal')
      .send({ enabled: true, password: PORTAL_B_PASSWORD })
      .expect(200);

    // Socio B precargado por el gimnasio B (se vincula al unirse por email/DNI).
    const preloadedB = await adminB
      .post('/api/members')
      .send({
        firstName: 'Bruno',
        lastName: 'GimnasioB',
        email: emailB,
        dni: `SEC-B-${stamp}`,
        health: {
          conditions: ['knee_pain'],
          injuries: 'LESION-SECRETA-B',
          medicalClearance: true,
          consentSigned: true,
        },
      })
      .expect(201);
    memberBId = preloadedB.body.member.id as number;

    await registerMember(emailB, 'Bruno', 'GimnasioB');
    const agentB = await loginAgent(emailB, MEMBER_PASSWORD);
    await agentB
      .post('/api/me/join-gym')
      .send({ gymId: gymBId, portalPassword: PORTAL_B_PASSWORD })
      .expect(200);

    const routineInput = {
      goal: 'muscle_gain',
      level: 'intermediate',
      daysPerWeek: 3,
      sessionMinutes: 60,
      equipment: ['bodyweight', 'dumbbells', 'machines', 'bench', 'bands'],
      sport: 'none',
      footballSeason: 'off_season',
      age: 24,
      conditions: [],
      injuries: '',
      medicalClearance: true,
      parq: [],
      notes: '',
    };
    const preview = await adminB
      .post(`/api/members/${memberBId}/routines/preview`)
      .send(routineInput)
      .expect(200);
    const saved = await adminB
      .post(`/api/members/${memberBId}/routines`)
      .send({ input: { ...routineInput, seed: preview.body.seed }, plan: preview.body.plan })
      .expect(201);
    routineBId = saved.body.routine.id as number;

    const usersB = await adminB.get('/api/gym/users?limit=100&offset=0').expect(200);
    const userB = usersB.body.users.find(
      (user: { email: string }) => user.email.toLowerCase() === emailB.toLowerCase(),
    );
    expect(userB).toBeTruthy();
    userBId = userB.id as number;

    // Socio A se une al gimnasio A por el flujo público normal.
    await registerMember(emailA, 'Alicia', 'GimnasioA');
    const agentA = await loginAgent(emailA, MEMBER_PASSWORD);
    await agentA
      .post('/api/me/join-gym')
      .send({ gymId: gymAId, portalPassword: PORTAL_A_PASSWORD })
      .expect(200);
    const meA = await agentA.get('/api/auth/me').expect(200);
    memberAId = meA.body.user.memberId as number;
    expect(memberAId).toBeTruthy();
  });

  afterAll(async () => {
    // Limpieza: no dejar datos de esta suite en el PostgreSQL compartido.
    try {
      for (const gymId of [gymAId, gymBId]) {
        if (gymId) await superAgent.delete(`/api/general/gyms/${gymId}`);
      }
      if (createdOnlyEmails.length > 0) {
        await db.execute('DELETE FROM users WHERE lower(email) = ANY($1::text[])', [
          createdOnlyEmails.map((email) => email.toLowerCase()),
        ]);
      }
      await db.execute("DELETE FROM rate_limit_counters WHERE key LIKE 'rl:member-join-gym:%'");
    } finally {
      await closeDb?.();
    }
  });

  describe('RLS y configuración de base', () => {
    it('todas las tablas de la app tienen RLS activado', async () => {
      const rows = await db.queryAll<{ relname: string; relrowsecurity: boolean }>(
        `SELECT c.relname, c.relrowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r'
         ORDER BY c.relname`,
      );
      expect(rows.map((row) => row.relname)).toContain('platform_settings');
      const withoutRls = rows
        .filter((row) => !row.relrowsecurity && row.relname !== 'schema_migrations')
        .map((row) => row.relname);
      expect(withoutRls).toEqual([]);
    });
  });

  describe('matriz de roles y autenticación', () => {
    it('rechaza anónimos en endpoints protegidos', async () => {
      await request(app).get('/api/auth/me').expect(401);
      await request(app).get('/api/me/profile').expect(401);
      await request(app).get('/api/members').expect(401);
      await request(app).get('/api/gym/portal').expect(401);
      await request(app).get('/api/general/gyms').expect(401);
    });

    it('envía cabeceras de seguridad y oculta el servidor', async () => {
      const response = await request(app).get('/api/health').expect(200);
      expect(response.headers['x-powered-by']).toBeUndefined();
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
      expect(response.headers['content-security-policy']).toContain("worker-src 'self'");
      expect(response.headers['content-security-policy']).toContain("manifest-src 'self'");
      expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    });

    it('rechaza IDs maliciosos y parámetros de búsqueda con comillas', async () => {
      const memberA = await loginAgent(emailA, MEMBER_PASSWORD);
      await memberA.get('/api/me/routines/1%20OR%201=1').expect(400);
      const search = await adminA
        .get(`/api/members?q=${encodeURIComponent("' OR '1'='1")}`)
        .expect(200);
      expect(Array.isArray(search.body.members)).toBe(true);
    });

    it('respeta la separación de roles', async () => {
      const memberA = await loginAgent(emailA, MEMBER_PASSWORD);
      await memberA.get('/api/members').expect(403);
      await memberA.get('/api/gym/portal').expect(403);
      await memberA.get('/api/general/gyms').expect(403);

      await adminA.get('/api/general/gyms').expect(403);
      await adminA.get('/api/general/audit-logs').expect(403);
      await adminA.get('/api/me/profile').expect(403);

      await superAgent.get('/api/members').expect(403);
      await superAgent.get('/api/me/profile').expect(403);
      await superAgent.get('/api/gym/users').expect(403);
    });

    it('webhook de Brevo exige token válido', async () => {
      await request(app)
        .post('/api/webhooks/brevo')
        .send({ event: 'hard_bounce', email: 'x@example.com' })
        .expect(401);
      await request(app)
        .post('/api/webhooks/brevo')
        .set('Authorization', 'Bearer token-invalido')
        .send({ event: 'hard_bounce', email: 'x@example.com' })
        .expect(401);
    });

    it('el mensaje de login no revela si el email existe', async () => {
      const email = `enum-${stamp}@example.com`;
      createdOnlyEmails.push(email);
      await registerMember(email);

      const exists = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'incorrecta-123' })
        .expect(401);
      const missing = await request(app)
        .post('/api/auth/login')
        .send({ email: `no-existe-${stamp}@example.com`, password: 'incorrecta-123' })
        .expect(401);

      expect(exists.body.error.message).toBe(missing.body.error.message);
      expect(exists.body.error.message).not.toMatch(/Te quedan/);
    });

    it('bloquea un POST con Origin cruzado y X-Forwarded-Host falsificado (CSRF)', async () => {
      const response = await adminA
        .post('/api/members')
        .set('Origin', 'https://evil.example')
        .set('X-Forwarded-Host', 'evil.example')
        .set('X-Forwarded-Proto', 'https')
        .send({ firstName: 'Atacante', lastName: 'CSRF' })
        .expect(403);
      expect(response.body.error.code).toBe('CSRF');

      // Un origen permitido (APP_URL) sí pasa el middleware y falla por validación.
      const allowed = await adminA
        .post('/api/members')
        .set('Origin', 'http://localhost:5173')
        .send({})
        .expect(400);
      expect(allowed.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('el rate limit de join-gym registra intentos en el store compartido', async () => {
      const email = `join-limit-${stamp}@example.com`;
      createdOnlyEmails.push(email);
      await registerMember(email);
      const agent = await loginAgent(email, MEMBER_PASSWORD);
      await agent
        .post('/api/me/join-gym')
        .send({ gymId: gymAId, portalPassword: 'password-incorrecta' })
        .expect(401);

      const row = await db.queryOne<{ count: number }>(
        `SELECT count(*)::int AS count FROM rate_limit_counters
         WHERE key LIKE 'rl:member-join-gym:%'`,
      );
      expect(row?.count ?? 0).toBeGreaterThan(0);
    });
  });

  describe('aislamiento multi-gimnasio e IDOR', () => {
    it('el admin de A no puede leer ni modificar socios de B', async () => {
      await adminA.get(`/api/members/${memberBId}`).expect(404);
      await adminA
        .patch(`/api/members/${memberBId}`)
        .send({ firstName: 'Hackeado' })
        .expect(404);
      await adminA.post(`/api/members/${memberBId}/archive`).expect(404);
      await adminA.get(`/api/members/${memberBId}/health/export`).expect(404);
      await adminA.delete(`/api/members/${memberBId}/health`).expect(404);
      await adminA.get(`/api/members/${memberBId}/duplicates`).expect(404);
      await adminA
        .post(`/api/members/${memberBId}/memberships`)
        .send({ planId: 1, startsOn: '2026-12-01', endsOn: '2026-12-31' })
        .expect(404);
      await adminB.get(`/api/members/${memberAId}`).expect(404);
    });

    it('las rutinas de B no son accesibles desde A ni desde otro socio', async () => {
      await adminA.get(`/api/routines/${routineBId}`).expect(404);
      await adminA.get(`/api/routines/${routineBId}/pdf`).expect(404);
      const memberA = await loginAgent(emailA, MEMBER_PASSWORD);
      await memberA.get(`/api/me/routines/${routineBId}`).expect(404);
    });

    it('el admin de A no puede gestionar la cuenta de un socio de B', async () => {
      const listA = await adminA.get('/api/gym/users?limit=100&offset=0').expect(200);
      expect(
        listA.body.users.some(
          (user: { email: string }) => user.email.toLowerCase() === emailB.toLowerCase(),
        ),
      ).toBe(false);
      await adminA
        .patch(`/api/gym/users/${userBId}`)
        .send({ status: 'disabled' })
        .expect(404);
      await adminA
        .post(`/api/gym/users/${userBId}/reset-password`)
        .send({ password: 'nueva-clave-123' })
        .expect(404);
    });

    it('el perfil del socio ignora campos sensibles (mass assignment)', async () => {
      const memberA = await loginAgent(emailA, MEMBER_PASSWORD);
      await memberA
        .patch('/api/me/profile')
        .send({
          firstName: 'Alicia',
          lastName: 'GimnasioA',
          role: 'super_admin',
          gymId: gymBId,
          memberId: 999999,
          status: 'archived',
        })
        .expect(200);
      const me = await memberA.get('/api/auth/me').expect(200);
      expect(me.body.user.role).toBe('member');
      expect(me.body.user.gymId).toBe(gymAId);
      expect(me.body.user.memberId).toBe(memberAId);
    });

    it('la sesión revocada no se puede reutilizar', async () => {
      const email = `logout-${stamp}@example.com`;
      createdOnlyEmails.push(email);
      await registerMember(email);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: MEMBER_PASSWORD })
        .expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[]).find((value) =>
        value.startsWith('gym_session='),
      );
      expect(cookie).toBeTruthy();
      const cookieHeader = cookie!.split(';')[0]!;
      await request(app).get('/api/me/profile').set('Cookie', cookieHeader).expect(200);
      await request(app).post('/api/auth/logout').set('Cookie', cookieHeader).expect(200);
      await request(app).get('/api/me/profile').set('Cookie', cookieHeader).expect(401);
    });
  });

  describe('datos sensibles y exportaciones', () => {
    it('los datos de salud no quedan en la auditoría', async () => {
      const created = await adminA
        .post('/api/members')
        .send({
          firstName: 'Salud',
          lastName: `Privada${stamp}`,
          health: {
            conditions: ['knee_pain'],
            injuries: 'LESION-PRIVADA-XYZ',
            medicalClearance: true,
            consentSigned: true,
          },
        })
        .expect(201);
      const memberId = created.body.member.id as number;
      await adminA.get(`/api/members/${memberId}/health/export`).expect(200);

      const audits = await db.queryAll<{ metadata: unknown }>(
        `SELECT metadata FROM audit_logs WHERE action = 'member.health.exported' AND entity_id = $1`,
        [memberId],
      );
      expect(audits.length).toBeGreaterThan(0);
      for (const row of audits) {
        expect(JSON.stringify(row.metadata)).not.toContain('LESION-PRIVADA-XYZ');
        expect(JSON.stringify(row.metadata)).not.toContain('knee_pain');
      }
    });

    it('la exportación CSV neutraliza fórmulas de los datos del socio', async () => {
      await adminA
        .post('/api/members')
        .send({
          firstName: 'Formula',
          lastName: `Csv${stamp}`,
          notes: '=HYPERLINK("http://evil.test","click")',
        })
        .expect(201);

      const exported = await adminA.get('/api/data/export/members?format=csv').expect(200);
      expect(exported.text).toContain(`"'=HYPERLINK(""http://evil.test"",""click"")"`);
      expect(exported.text).not.toContain(`"=HYPERLINK`);
    });
  });
});
