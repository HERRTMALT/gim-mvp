import type {
  AuthUser,
  MemberImportReport,
  MemberImportRowReport,
  RoutinePlan,
} from '../../../shared/types';
import ExcelJS from 'exceljs';
import { toCsv } from '../../domain/csv';
import { parseMemberImport } from '../../domain/member-import';
import { toIso } from '../../shared/dates';
import { createImportedMember } from '../members/repository';
import { recordAudit } from '../audit/repository';
import {
  listActivePlans,
  listEventsForExport,
  listExistingMemberKeys,
  listMembersForExport,
  listMembershipsForExport,
  listRoutinesForExport,
  type ImportPlanRow,
} from './repository';

export const EXPORT_ENTITIES = ['members', 'memberships', 'routines', 'events'] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];
export type ExportFormat = 'csv' | 'json' | 'xlsx';

export type DataExport = {
  filename: string;
  format: ExportFormat;
  body: string | unknown[] | Buffer;
};

function dateOnly(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return toIso(value).slice(0, 10);
}

function parsePlan(value: unknown): Partial<RoutinePlan> {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as Partial<RoutinePlan>;
    } catch {
      return {};
    }
  }
  if (typeof value === 'object') return value as Partial<RoutinePlan>;
  return {};
}

async function buildExport(entity: ExportEntity): Promise<{ rows: unknown[]; headers: string[]; csvRows: Array<Array<string | number | null>> }> {
  if (entity === 'members') {
    const rows = await listMembersForExport();
    return {
      headers: [
        'id',
        'nombre',
        'apellido',
        'dni',
        'fecha_nacimiento',
        'telefono',
        'email',
        'direccion',
        'contacto_emergencia',
        'telefono_emergencia',
        'estado',
        'notas',
        'alta',
      ],
      csvRows: rows.map((row) => [
        row.id,
        row.first_name,
        row.last_name,
        row.dni,
        row.birth_date,
        row.phone,
        row.email,
        row.address,
        row.emergency_name,
        row.emergency_phone,
        row.status,
        row.notes,
        dateOnly(row.created_at),
      ]),
      rows: rows.map((row) => ({
        id: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        dni: row.dni,
        birthDate: row.birth_date,
        phone: row.phone,
        email: row.email,
        address: row.address,
        emergencyName: row.emergency_name,
        emergencyPhone: row.emergency_phone,
        status: row.status,
        notes: row.notes,
        createdAt: toIso(row.created_at),
      })),
    };
  }

  if (entity === 'memberships') {
    const rows = await listMembershipsForExport();
    return {
      headers: [
        'id',
        'socio_id',
        'nombre',
        'apellido',
        'dni',
        'plan',
        'dias_por_semana',
        'precio_centavos',
        'inicio',
        'fin',
        'estado',
        'notas',
        'creada',
      ],
      csvRows: rows.map((row) => [
        row.id,
        row.member_id,
        row.first_name,
        row.last_name,
        row.dni,
        row.plan_name,
        row.days_per_week,
        row.price_cents,
        row.starts_on,
        row.ends_on,
        row.status,
        row.notes,
        dateOnly(row.created_at),
      ]),
      rows: rows.map((row) => ({
        id: row.id,
        memberId: row.member_id,
        firstName: row.first_name,
        lastName: row.last_name,
        dni: row.dni,
        planName: row.plan_name,
        daysPerWeek: row.days_per_week,
        priceCents: row.price_cents,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        status: row.status,
        notes: row.notes,
        createdAt: toIso(row.created_at),
      })),
    };
  }

  if (entity === 'routines') {
    const rows = await listRoutinesForExport();
    const headers = [
      'rutina_id',
      'socio_id',
      'nombre',
      'apellido',
      'dni',
      'version',
      'estado',
      'origen',
      'reglas_version',
      'creada',
      'objetivo',
      'nivel',
      'dias_por_semana',
      'duracion_min',
      'dia_numero',
      'dia_nombre',
      'dia_foco',
      'bloque',
      'ejercicio_numero',
      'ejercicio',
      'patron',
      'series',
      'repeticiones',
      'descanso_seg',
      'rpe',
      'notas_ejercicio',
    ];
    const flattened: Array<Record<string, unknown>> = [];
    const csvRows: Array<Array<string | number | null>> = [];

    for (const row of rows) {
      const plan = parsePlan(row.plan);
      const summary = (plan.summary ?? {}) as Partial<RoutinePlan['summary']>;
      const days = Array.isArray(plan.days) ? plan.days : [];
      const base = {
        rutinaId: row.id,
        socioId: row.member_id,
        nombre: row.first_name,
        apellido: row.last_name,
        dni: row.dni,
        version: row.version,
        estado: row.status,
        origen: row.source,
        reglasVersion: row.rules_version,
        creada: toIso(row.created_at),
        creadaFecha: dateOnly(row.created_at),
        objetivo: summary.goalLabel ?? summary.goal ?? '',
        nivel: summary.levelLabel ?? summary.level ?? '',
        diasPorSemana: summary.daysPerWeek ?? '',
        duracionMin: summary.sessionMinutes ?? '',
      };

      const pushRow = (entry: {
        diaNumero: number | '';
        diaNombre: string;
        diaFoco: string;
        bloque: string;
        ejercicioNumero: number | '';
        ejercicio: string;
        patron: string;
        series: number | '';
        repeticiones: string;
        descansoSeg: number | '';
        rpe: number | null | '';
        notasEjercicio: string;
      }) => {
        flattened.push({
          routineId: base.rutinaId,
          memberId: base.socioId,
          firstName: base.nombre,
          lastName: base.apellido,
          dni: base.dni,
          version: base.version,
          status: base.estado,
          source: base.origen,
          rulesVersion: base.reglasVersion,
          createdAt: base.creada,
          goal: base.objetivo,
          level: base.nivel,
          daysPerWeek: base.diasPorSemana,
          sessionMinutes: base.duracionMin,
          dayNumber: entry.diaNumero,
          dayName: entry.diaNombre,
          dayFocus: entry.diaFoco,
          blockType: entry.bloque,
          exerciseNumber: entry.ejercicioNumero,
          exerciseName: entry.ejercicio,
          pattern: entry.patron,
          sets: entry.series,
          reps: entry.repeticiones,
          restSec: entry.descansoSeg,
          rpe: entry.rpe,
          exerciseNotes: entry.notasEjercicio,
        });
        csvRows.push([
          base.rutinaId,
          base.socioId,
          base.nombre,
          base.apellido,
          base.dni,
          base.version,
          base.estado,
          base.origen,
          base.reglasVersion,
          base.creadaFecha,
          String(base.objetivo),
          String(base.nivel),
          base.diasPorSemana === '' ? null : Number(base.diasPorSemana),
          base.duracionMin === '' ? null : Number(base.duracionMin),
          entry.diaNumero === '' ? null : entry.diaNumero,
          entry.diaNombre,
          entry.diaFoco,
          entry.bloque,
          entry.ejercicioNumero === '' ? null : entry.ejercicioNumero,
          entry.ejercicio,
          entry.patron,
          entry.series === '' ? null : entry.series,
          entry.repeticiones,
          entry.descansoSeg === '' ? null : entry.descansoSeg,
          entry.rpe === '' ? null : entry.rpe,
          entry.notasEjercicio,
        ]);
      };

      if (days.length === 0) {
        pushRow({
          diaNumero: '',
          diaNombre: '',
          diaFoco: '',
          bloque: '',
          ejercicioNumero: '',
          ejercicio: '',
          patron: '',
          series: '',
          repeticiones: '',
          descansoSeg: '',
          rpe: '',
          notasEjercicio: '',
        });
        continue;
      }

      days.forEach((day, dayIndex) => {
        const blocks = Array.isArray(day?.blocks) ? day.blocks : [];
        const dayFocus = Array.isArray(day?.focus) ? day.focus.join(' | ') : '';
        let exerciseNumber = 0;
        let dayHasExercises = false;

        for (const block of blocks) {
          const exercises = Array.isArray(block?.exercises) ? block.exercises : [];
          for (const exercise of exercises) {
            dayHasExercises = true;
            exerciseNumber += 1;
            pushRow({
              diaNumero: dayIndex + 1,
              diaNombre: day?.name ?? '',
              diaFoco: dayFocus,
              bloque: block?.type ?? '',
              ejercicioNumero: exerciseNumber,
              ejercicio: exercise?.name ?? '',
              patron: exercise?.pattern ?? '',
              series: typeof exercise?.sets === 'number' ? exercise.sets : '',
              repeticiones: exercise?.reps ?? '',
              descansoSeg: typeof exercise?.restSec === 'number' ? exercise.restSec : '',
              rpe: typeof exercise?.rpe === 'number' ? exercise.rpe : null,
              notasEjercicio: exercise?.notes ?? '',
            });
          }
        }

        if (!dayHasExercises) {
          pushRow({
            diaNumero: dayIndex + 1,
            diaNombre: day?.name ?? '',
            diaFoco: dayFocus,
            bloque: '',
            ejercicioNumero: '',
            ejercicio: '',
            patron: '',
            series: '',
            repeticiones: '',
            descansoSeg: '',
            rpe: '',
            notasEjercicio: '',
          });
        }
      });
    }

    return { headers, csvRows, rows: flattened };
  }

  const rows = await listEventsForExport();
  return {
    headers: [
      'id',
      'titulo',
      'descripcion',
      'fecha_evento',
      'cierre_inscripcion',
      'limite_cancelacion',
      'estado',
      'max_asistentes',
      'inscriptos',
      'creado',
    ],
    csvRows: rows.map((row) => [
      row.id,
      row.title,
      row.description,
      toIso(row.event_at),
      toIso(row.registration_closes_at),
      toIso(row.cancellation_deadline),
      row.status,
      row.max_attendees,
      row.inscription_count,
      dateOnly(row.created_at),
    ]),
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      eventAt: toIso(row.event_at),
      registrationClosesAt: toIso(row.registration_closes_at),
      cancellationDeadline: toIso(row.cancellation_deadline),
      status: row.status,
      maxAttendees: row.max_attendees,
      inscriptionCount: row.inscription_count,
      createdAt: toIso(row.created_at),
    })),
  };
}

async function toXlsxBuffer(entity: ExportEntity, headers: string[], csvRows: Array<Array<string | number | null>>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(entity);
  sheet.addRow(headers);
  for (const row of csvRows) sheet.addRow(row);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((col) => {
    let max = 10;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const len = String(cell.value ?? '').length;
      if (len > max) max = Math.min(len, 40);
    });
    col.width = max + 2;
  });
  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

export async function exportData(
  entity: ExportEntity,
  format: ExportFormat,
  actor: AuthUser,
): Promise<DataExport> {
  const { rows, headers, csvRows } = await buildExport(entity);

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'data.exported',
    entityType: entity,
    metadata: { format, count: rows.length },
  });

  let body: string | unknown[] | Buffer = rows;
  if (format === 'csv') body = toCsv(headers, csvRows);
  if (format === 'xlsx') body = await toXlsxBuffer(entity, headers, csvRows);

  return {
    filename: `${entity}.${format}`,
    format,
    body,
  };
}

function normalizeKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizePlanName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function findPlan(name: string, plans: ImportPlanRow[]): ImportPlanRow | undefined {
  const normalized = normalizePlanName(name);
  const byName = plans.find((plan) => normalizePlanName(plan.name) === normalized);
  if (byName) return byName;

  const days = Number(normalized);
  if (Number.isInteger(days)) return plans.find((plan) => plan.days_per_week === days);
  return undefined;
}

export async function importMembers(
  content: string,
  dryRun: boolean,
  actor: AuthUser,
  fileName?: string,
): Promise<MemberImportReport> {
  const parsed = await parseMemberImport(content, fileName);
  const plans = await listActivePlans();
  const existing = await listExistingMemberKeys();
  const seenDni = new Set(
    existing.map((row) => normalizeKey(row.dni)).filter(Boolean),
  );
  const seenEmail = new Set(
    existing.map((row) => normalizeKey(row.email)).filter(Boolean),
  );

  const rows: MemberImportRowReport[] = parsed.rows.map((row) => {
    const errors = [...row.errors];
    const plan = row.planName ? findPlan(row.planName, plans) : undefined;
    if (row.planName && !plan) errors.push(`Plan no encontrado: ${row.planName}`);

    const dniKey = normalizeKey(row.input.dni);
    const emailKey = normalizeKey(row.input.email);
    const duplicate =
      (dniKey !== '' && seenDni.has(dniKey)) ||
      (emailKey !== '' && seenEmail.has(emailKey));

    let status: MemberImportRowReport['status'] = 'valid';
    if (errors.length > 0) {
      status = 'invalid';
    } else if (duplicate) {
      status = 'duplicate';
      errors.push('Ya existe un socio con ese DNI o email');
    } else {
      if (dniKey) seenDni.add(dniKey);
      if (emailKey) seenEmail.add(emailKey);
    }

    return {
      rowNumber: row.rowNumber,
      status,
      errors,
      firstName: row.input.firstName,
      lastName: row.input.lastName,
      dni: row.input.dni,
      email: row.input.email,
      planName: plan?.name ?? row.planName,
      membershipStartsOn: row.membershipStartsOn,
      membershipEndsOn: row.membershipEndsOn,
    };
  });

  let importedRows = 0;

  if (!dryRun) {
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (row.status !== 'valid') continue;
      const parsedRow = parsed.rows[index];
      const plan = parsedRow.planName ? findPlan(parsedRow.planName, plans) : undefined;

      await createImportedMember(
        parsedRow.input,
        plan && parsedRow.membershipStartsOn && parsedRow.membershipEndsOn
          ? {
              planId: plan.id,
              priceCents: plan.price_cents,
              startsOn: parsedRow.membershipStartsOn,
              endsOn: parsedRow.membershipEndsOn,
            }
          : null,
      );
      importedRows += 1;
    }

    await recordAudit({
      actorId: actor.id,
      gymId: actor.gymId,
      action: 'members.imported',
      entityType: 'member',
      metadata: {
        imported: importedRows,
        invalid: rows.filter((row) => row.status === 'invalid').length,
        duplicates: rows.filter((row) => row.status === 'duplicate').length,
      },
    });
  }

  const validRows = rows.filter((row) => row.status === 'valid').length;
  const invalidRows = rows.filter((row) => row.status === 'invalid').length;
  const duplicateRows = rows.filter((row) => row.status === 'duplicate').length;

  return {
    dryRun,
    totalRows: rows.length,
    validRows,
    invalidRows,
    duplicateRows,
    importedRows,
    errors: parsed.errors,
    rows,
  };
}
