import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBackupNames,
  decryptBackupBuffer,
  encryptBackupBuffer,
  pruneBackups,
} from '../src/server/infra/backup';
import { hashPassword, safeCompare, verifyPassword } from '../src/server/modules/auth/password';
import { LoginThrottle } from '../src/server/modules/auth/throttle';
import { displayDate, plusDays, plusMonths } from '../src/server/shared/dates';
import { isSessionUnauthorized } from '../src/client/lib/api';
import { parseCsv, toCsv } from '../src/server/domain/csv';
import { normalizeImportDate, parseMemberImport } from '../src/server/domain/member-import';
import { billingState } from '../src/server/modules/billing/service';
import {
  generateRoutine,
  RoutineSafetyError,
  RULES_VERSION,
} from '../src/server/domain/routines/engine';
import { EXERCISES } from '../src/server/domain/routines/exercises';
import type { RoutineInput } from '../src/shared/types';
import {
  deleteAccountSchema,
  joinGymSchema,
  membersQuerySchema,
  paginationSchema,
  registerSchema,
} from '../src/shared/schemas';

const baseInput: RoutineInput = {
  goal: 'general_health',
  level: 'beginner',
  daysPerWeek: 3,
  sessionMinutes: 60,
  equipment: ['bodyweight', 'dumbbells', 'machines', 'bench', 'bands'],
  sport: 'none',
  footballSeason: 'off_season',
  age: 30,
  conditions: [],
  injuries: '',
  medicalClearance: true,
  parq: [],
  notes: '',
};

function allExercises(plan: ReturnType<typeof generateRoutine>['plan']) {
  return plan.days.flatMap((day) => day.blocks.flatMap((block) => block.exercises));
}

describe('password hashing', () => {
  it('verifica una contraseña hasheada', () => {
    const hash = hashPassword('clave-segura');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('clave-segura', hash)).toBe(true);
    expect(verifyPassword('otra-clave', hash)).toBe(false);
  });

  it('rechaza hashes con formato inválido', () => {
    expect(verifyPassword('x', 'texto-plano')).toBe(false);
    expect(verifyPassword('x', 'bcrypt$salt$hash')).toBe(false);
  });

  it('compara strings en tiempo constante', () => {
    expect(safeCompare('admin123', 'admin123')).toBe(true);
    expect(safeCompare('admin123', 'admin124')).toBe(false);
    expect(safeCompare('corto', 'una-clave-mucho-mas-larga')).toBe(false);
  });
});

describe('bloqueo progresivo de login', () => {
  function createThrottle() {
    return new LoginThrottle({
      freeAttempts: 3,
      baseDelayMs: 1_000,
      maxDelayMs: 8_000,
      resetAfterMs: 60_000,
    });
  }

  it('no exige espera en los primeros 3 fallos y luego duplica la espera', () => {
    const throttle = createThrottle();
    const key = 'ip-1';
    const start = 1_000_000;

    expect(throttle.registerFailure(key, start)).toBe(0);
    expect(throttle.attemptsRemaining(key, start)).toBe(2);
    expect(throttle.registerFailure(key, start)).toBe(0);
    expect(throttle.attemptsRemaining(key, start)).toBe(1);
    expect(throttle.registerFailure(key, start)).toBe(1_000);
    expect(throttle.attemptsRemaining(key, start)).toBe(0);

    // La espera se respeta hasta que vence.
    expect(throttle.waitMs(key, start + 400)).toBe(600);
    expect(throttle.waitMs(key, start + 1_000)).toBe(0);

    // Cada fallo nuevo duplica: 2 s, 4 s, 8 s (tope).
    expect(throttle.registerFailure(key, start + 1_000)).toBe(2_000);
    expect(throttle.registerFailure(key, start + 3_000)).toBe(4_000);
    expect(throttle.registerFailure(key, start + 7_000)).toBe(8_000);
    expect(throttle.registerFailure(key, start + 15_000)).toBe(8_000);
  });

  it('se reinicia tras un login correcto', () => {
    const throttle = createThrottle();
    const key = 'ip-2';
    const start = 2_000_000;

    throttle.registerFailure(key, start);
    throttle.registerFailure(key, start);
    throttle.registerFailure(key, start);
    expect(throttle.waitMs(key, start + 100)).toBeGreaterThan(0);

    throttle.clear(key);
    expect(throttle.waitMs(key, start + 100)).toBe(0);
    expect(throttle.attemptsRemaining(key, start + 100)).toBe(3);
  });

  it('se reinicia después de un periodo largo sin fallos', () => {
    const throttle = createThrottle();
    const key = 'ip-3';
    const start = 3_000_000;

    throttle.registerFailure(key, start);
    throttle.registerFailure(key, start);
    expect(throttle.attemptsRemaining(key, start)).toBe(1);

    // Pasó más de resetAfterMs: vuelve a tener los 3 intentos libres.
    expect(throttle.attemptsRemaining(key, start + 60_001)).toBe(3);
    expect(throttle.registerFailure(key, start + 60_001)).toBe(0);
  });

  it('mantiene el estado separado por cliente', () => {
    const throttle = createThrottle();
    const start = 4_000_000;

    throttle.registerFailure('ip-a', start);
    throttle.registerFailure('ip-a', start);
    throttle.registerFailure('ip-a', start);

    expect(throttle.waitMs('ip-a', start)).toBe(1_000);
    expect(throttle.waitMs('ip-b', start)).toBe(0);
  });
});

describe('fechas de membresía', () => {
  it('suma días respetando el calendario', () => {
    expect(plusDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(plusDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('suma meses con fin de mes ajustado', () => {
    expect(plusMonths('2026-01-15', 1)).toBe('2026-02-15');
    expect(plusMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(plusMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('formatea fechas y normaliza timestamps', () => {
    expect(displayDate('2026-11-06')).toBe('06/11/2026');
    expect(displayDate(null)).toBe('—');
  });
});

describe('generador de rutinas', () => {
  it('genera la cantidad de días solicitada para 3, 4 y 5 días', () => {
    for (const daysPerWeek of [3, 4, 5]) {
      const { plan, rulesVersion } = generateRoutine(
        { ...baseInput, daysPerWeek },
        EXERCISES,
        1234,
      );
      expect(plan.days).toHaveLength(daysPerWeek);
      expect(plan.days.every((day) => day.blocks.length > 0)).toBe(true);
      expect(plan.summary.daysPerWeek).toBe(daysPerWeek);
      expect(rulesVersion).toBe(RULES_VERSION);
    }
  });

  it('es determinístico para la misma semilla', () => {
    const first = generateRoutine({ ...baseInput, daysPerWeek: 4 }, EXERCISES, 42);
    const second = generateRoutine({ ...baseInput, daysPerWeek: 4 }, EXERCISES, 42);
    expect(second.plan).toEqual(first.plan);
    expect(second.warnings).toEqual(first.warnings);
  });

  it('bloquea la generación ante señales de alarma', () => {
    for (const condition of ['chest_pain', 'heart_condition', 'recent_surgery', 'pregnancy'] as const) {
      expect(() =>
        generateRoutine({ ...baseInput, conditions: [condition] }, EXERCISES, 1),
      ).toThrow(RoutineSafetyError);
    }
  });

  it('evita ejercicios contraindicados para dolor de rodilla', () => {
    const { plan } = generateRoutine(
      { ...baseInput, conditions: ['knee_pain'], daysPerWeek: 4 },
      EXERCISES,
      7,
    );
    const blocked = new Set(
      EXERCISES.filter(
        (exercise) =>
          exercise.contraindications.includes('knee_flexion') ||
          exercise.contraindications.includes('impact'),
      ).map((exercise) => exercise.name),
    );
    const generated = allExercises(plan);
    expect(generated.length).toBeGreaterThan(0);
    expect(generated.every((exercise) => !blocked.has(exercise.name))).toBe(true);
  });

  it('agrupa las advertencias de reemplazo en un solo mensaje', () => {
    const { warnings } = generateRoutine(
      { ...baseInput, conditions: ['knee_pain', 'lower_back_pain'], daysPerWeek: 5 },
      EXERCISES,
      99,
    );
    const replacementWarnings = warnings.filter((warning) =>
      warning.includes('Se adaptaron algunos patrones'),
    );
    expect(replacementWarnings).toHaveLength(1);
    const missingWarnings = warnings.filter((warning) =>
      warning.includes('No se encontraron ejercicios compatibles'),
    );
    expect(missingWarnings.length).toBeLessThanOrEqual(1);
  });

  it('incluye advertencia cuando falta el apto médico', () => {
    const { warnings } = generateRoutine(
      { ...baseInput, medicalClearance: false },
      EXERCISES,
      5,
    );
    expect(warnings.some((warning) => warning.includes('apto médico'))).toBe(true);
  });
});

describe('esquema de alta pública', () => {
  const valid = {
    firstName: 'Ana',
    lastName: 'Gómez',
    email: 'ana@example.com',
    password: 'clave-segura-123',
  };

  it('crea la cuenta sin datos de gimnasio y exige nombre, email y contraseña', () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
    expect(registerSchema.safeParse({ ...valid, firstName: '' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, email: 'no-es-email' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, password: 'corta' }).success).toBe(false);
  });

  it('valida la unión a un gimnasio y la eliminación de cuenta', () => {
    expect(joinGymSchema.safeParse({ gymId: 3, portalPassword: 'x' }).success).toBe(true);
    expect(joinGymSchema.safeParse({ gymId: 0, portalPassword: 'x' }).success).toBe(false);
    expect(joinGymSchema.safeParse({ gymId: 3, portalPassword: '' }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: 'actual' }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ password: '' }).success).toBe(false);
  });

  it('solo cierra la sesión ante un 401 de sesión vencida', () => {
    expect(isSessionUnauthorized('/me/profile', 401)).toBe(true);
    expect(isSessionUnauthorized('/auth/me', 401)).toBe(true);
    expect(isSessionUnauthorized('/auth/login', 401)).toBe(false);
    expect(isSessionUnauthorized('/me/join-gym', 401)).toBe(false);
    expect(isSessionUnauthorized('/me/account', 401)).toBe(false);
    expect(isSessionUnauthorized('/auth/password', 401)).toBe(false);
    expect(isSessionUnauthorized('/me/profile', 403)).toBe(false);
  });
});

describe('paginación', () => {
  it('aplica defaults y rechaza límites y offsets inválidos', () => {
    expect(paginationSchema.parse({})).toEqual({ limit: 25, offset: 0 });
    expect(paginationSchema.parse({ limit: '100', offset: '20' })).toEqual({ limit: 100, offset: 20 });
    expect(paginationSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: 1.5 }).success).toBe(false);
    expect(paginationSchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(paginationSchema.safeParse({ offset: 1.2 }).success).toBe(false);
  });

  it('valida los filtros de socios paginados', () => {
    expect(membersQuerySchema.parse({})).toEqual({ q: '', limit: 25, offset: 0 });
    expect(
      membersQuerySchema.parse({ q: ' ana ', status: 'active', membership: 'missing', limit: 10, offset: 5 }),
    ).toEqual({ q: 'ana', status: 'active', membership: 'missing', limit: 10, offset: 5 });
    expect(membersQuerySchema.safeParse({ status: 'archivado' }).success).toBe(false);
    expect(membersQuerySchema.safeParse({ membership: 'otra' }).success).toBe(false);
  });
});

describe('importación y exportación CSV', () => {
  it('parsea comas, punto y coma, BOM, comillas y saltos de línea', () => {
    const comma = parseCsv('\uFEFFnombre,apellido,notas\r\nAna,"Pérez, Ana","Dice ""hola"""\r\n');
    expect(comma).toEqual([
      ['nombre', 'apellido', 'notas'],
      ['Ana', 'Pérez, Ana', 'Dice "hola"'],
    ]);

    const semicolon = parseCsv('nombre;apellido\nAna;Pérez\n');
    expect(semicolon).toEqual([
      ['nombre', 'apellido'],
      ['Ana', 'Pérez'],
    ]);

    const multiline = parseCsv('nombre,notas\nAna,"línea 1\nlínea 2"\n');
    expect(multiline[1][1]).toBe('línea 1\nlínea 2');
  });

  it('serializa CSV escapando comillas y separadores', () => {
    const csv = toCsv(['nombre', 'notas'], [['Ana', 'Dice "hola", chau']]);
    expect(csv).toBe('"nombre","notas"\r\n"Ana","Dice ""hola"", chau"\r\n');
  });

  it('neutraliza fórmulas al exportar CSV', () => {
    const csv = toCsv(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      [['=1+1', '+SUM(A1:A2)', '-2+3', '@SUM(1)', ' =cmd', -5]],
    );
    expect(csv).toContain(`"'=1+1"`);
    expect(csv).toContain(`"'+SUM(A1:A2)"`);
    expect(csv).toContain(`"'-2+3"`);
    expect(csv).toContain(`"'@SUM(1)"`);
    expect(csv).toContain(`"' =cmd"`);
    // Los números (aunque sean negativos) no se neutralizan.
    expect(csv).toContain(',"-5"\r\n');
  });

  it('normaliza fechas ISO, DD/MM/AAAA y serial de Excel', () => {
    expect(normalizeImportDate('2026-12-12')).toBe('2026-12-12');
    expect(normalizeImportDate('12/12/2026')).toBe('2026-12-12');
    expect(normalizeImportDate('12-12-26')).toBe('2026-12-12');
    expect(normalizeImportDate('46368')).toBe('2026-12-12');
    expect(normalizeImportDate('31/02/2026')).toBeNull();
    expect(normalizeImportDate('cualquier cosa')).toBeNull();
  });

  it('valida filas y arma el reporte de importación', async () => {
    const parsed = await parseMemberImport(
      'nombre,apellido,dni,email,plan,cuota_inicio,cuota_fin\n' +
        'Ana,Pérez,30111222,ana@example.com,Plan 3 días,01/12/2026,01/01/2027\n' +
        'Bruno,,123,bruno@example.com,,,\n' +
        'Carla,Gómez,456,carla@example.com,Plan inexistente,2026-12-01,2026-12-31\n',
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toMatchObject({
      planName: 'Plan 3 días',
      membershipStartsOn: '2026-12-01',
      membershipEndsOn: '2027-01-01',
    });
    expect(parsed.rows[0].errors).toEqual([]);
    expect(parsed.rows[1].errors.join(' ')).toContain('Falta el apellido');
    expect(parsed.rows[2].errors).toEqual([]);
  });

  it('rechaza archivos sin las columnas obligatorias', async () => {
    const parsed = await parseMemberImport('dni,email\n30111222,ana@example.com\n');
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors).toContain('Faltan las columnas obligatorias: nombre y apellido');
  });

  it('calcula estado de cobro B6 (vencido/gracia/por vencer/al día)', () => {
    const base = { status: 'active' as const, grace_days: 5, monthly_price_cents: 1000, paid_until: null as string | null };
    expect(billingState({ ...base, paid_until: null }, '2026-12-12')).toBe('none');
    expect(billingState({ ...base, paid_until: '2026-12-31', monthly_price_cents: 0 }, '2026-12-12')).toBe('none');
    expect(billingState({ ...base, paid_until: '2026-12-31' }, '2026-12-12')).toBe('ok');
    expect(billingState({ ...base, paid_until: '2026-12-14' }, '2026-12-12')).toBe('due_soon'); // vence en 2d
    expect(billingState({ ...base, paid_until: '2026-12-10' }, '2026-12-12')).toBe('grace'); // vencido, dentro gracia
    expect(billingState({ ...base, paid_until: '2026-12-01' }, '2026-12-12')).toBe('over_grace'); // gracia agotada
  });

  it('importa socios desde un Excel (.xlsx)', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Socios');
    ws.addRow(['nombre', 'apellido', 'dni', 'email']);
    ws.addRow(['Ana', 'Pérez', '30111222', 'ana@example.com']);
    ws.addRow(['Bruno', 'López', '28999000', 'bruno@example.com']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const content = buf.toString('base64');

    const parsed = await parseMemberImport(content, 'socios.xlsx');
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].input.firstName).toBe('Ana');
    expect(parsed.rows[0].input.lastName).toBe('Pérez');
    expect(parsed.rows[0].errors).toEqual([]);
    expect(parsed.rows[1].input.firstName).toBe('Bruno');
  });
});

describe('backups cifrados y retención', () => {
  it('cifra y descifra un dump y rechaza clave o payload inválido', () => {
    const sample = Buffer.from('-- sql dump\nSELECT 1;\n', 'utf8');
    const key = 'clave-backup-segura-12345';
    const encrypted = encryptBackupBuffer(sample, key);

    expect(encrypted.subarray(0, 6).toString('ascii')).toBe('GYMBK1');
    expect(decryptBackupBuffer(encrypted, key).equals(sample)).toBe(true);
    expect(() => decryptBackupBuffer(encrypted, 'clave-incorrecta-12345')).toThrow();
    expect(() => encryptBackupBuffer(sample, 'corta')).toThrow();
  });

  it('arma nombres diarios/mensuales y respeta retención al podar', async () => {
    const first = buildBackupNames(new Date('2026-12-01T03:00:00Z'));
    expect(first).toEqual({
      dailyName: 'gym-2026-12-01.sql.gz.enc',
      monthlyName: 'gym-2026-12.sql.gz.enc',
      isFirstOfMonth: true,
    });

    const dir = await mkdtemp(path.join(os.tmpdir(), 'gym-backup-test-'));
    try {
      for (let day = 1; day <= 33; day += 1) {
        const name = `gym-2026-12-${String(day).padStart(2, '0')}.sql.gz.enc`;
        await writeFile(path.join(dir, name), 'x');
      }
      await writeFile(path.join(dir, 'readme.txt'), 'keep');

      const deleted = await pruneBackups(dir, 30);
      expect(deleted).toEqual([
        'gym-2026-12-03.sql.gz.enc',
        'gym-2026-12-02.sql.gz.enc',
        'gym-2026-12-01.sql.gz.enc',
      ]);

      const remaining = await readdir(dir);
      expect(remaining.filter((name) => name.endsWith('.sql.gz.enc'))).toHaveLength(30);
      expect(remaining).toContain('readme.txt');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
