import { z } from 'zod';
import ExcelJS from 'exceljs';
import { parseCsv } from './csv';

const looseText = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`);

const importRowSchema = z.object({
  firstName: z.string().trim().min(1, 'Falta el nombre').max(80, 'Máximo 80 caracteres'),
  lastName: z.string().trim().min(1, 'Falta el apellido').max(80, 'Máximo 80 caracteres'),
  dni: looseText(30).default(''),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de nacimiento inválida')
    .nullable()
    .default(null),
  phone: looseText(40).default(''),
  email: looseText(120).default(''),
  address: looseText(200).default(''),
  emergencyName: looseText(120).default(''),
  emergencyPhone: looseText(40).default(''),
  notes: looseText(2000).default(''),
  status: z.enum(['active', 'inactive']).default('active'),
});

export type MemberImportInput = z.infer<typeof importRowSchema>;

export type MemberImportRow = {
  rowNumber: number;
  input: MemberImportInput;
  planName: string | null;
  membershipStartsOn: string | null;
  membershipEndsOn: string | null;
  errors: string[];
};

export type ParsedMemberImport = {
  errors: string[];
  rows: MemberImportRow[];
};

const HEADER_ALIASES: Record<string, keyof MemberImportColumns> = {
  nombre: 'firstName',
  first_name: 'firstName',
  apellido: 'lastName',
  last_name: 'lastName',
  dni: 'dni',
  documento: 'dni',
  email: 'email',
  correo: 'email',
  telefono: 'phone',
  fecha_nacimiento: 'birthDate',
  nacimiento: 'birthDate',
  direccion: 'address',
  contacto_emergencia: 'emergencyName',
  emergencia_nombre: 'emergencyName',
  telefono_emergencia: 'emergencyPhone',
  emergencia_telefono: 'emergencyPhone',
  notas: 'notes',
  estado: 'status',
  plan: 'planName',
  plan_nombre: 'planName',
  cuota_inicio: 'membershipStartsOn',
  inicio_cuota: 'membershipStartsOn',
  cuota_fin: 'membershipEndsOn',
  fin_cuota: 'membershipEndsOn',
};

type MemberImportColumns = {
  firstName: number;
  lastName: number;
  dni: number;
  birthDate: number;
  phone: number;
  email: number;
  address: number;
  emergencyName: number;
  emergencyPhone: number;
  notes: number;
  status: number;
  planName: number;
  membershipStartsOn: number;
  membershipEndsOn: number;
};

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_');
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Acepta AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA y serial de Excel. */
export function normalizeImportDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return isRealDate(trimmed) ? trimmed : null;
  }

  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(trimmed);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isRealDate(iso) ? iso : null;
  }

  if (/^\d{5}$/.test(trimmed)) {
    const days = Number(trimmed);
    const date = new Date(Date.UTC(1899, 11, 30) + days * 86_400_000);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }

  return null;
}

function isRealDate(iso: string): boolean {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function normalizeStatus(value: string): { status: 'active' | 'inactive' } | { error: string } {
  const normalized = normalizeHeader(value);
  if (!normalized || normalized === 'activo' || normalized === 'active') {
    return { status: 'active' };
  }
  if (normalized === 'inactivo' || normalized === 'inactive') {
    return { status: 'inactive' };
  }
  return { error: 'Estado inválido: usá activo o inactivo' };
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as { text?: string; result?: unknown; richText?: Array<{ text?: string }>; formula?: unknown };
    if (typeof v.result === 'string' || typeof v.result === 'number') return String(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((p) => p.text ?? '').join('');
    if (typeof v.text === 'string') return v.text;
  }
  return String(value);
}

async function parseXlsx(content: string): Promise<string[][]> {
  // content may be base64 (from client) or raw binary string
  const buf = Buffer.from(content, 'base64');
  // basic sanity: xlsx/zip starts with PK
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    // not a zip/xlsx binary; treat as plain text CSV
    return parseCsv(content);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buf as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as unknown[];
    // exceljs row.values is 1-indexed (index 0 is undefined)
    const cells: string[] = [];
    const max = Math.max(values?.length ?? 0, 0);
    for (let i = 1; i < max; i++) {
      cells.push(cellToString(values[i]).trim());
    }
    // also handle case where values is a normal array
    if (max === 0 && Array.isArray(values)) {
      for (let i = 0; i < values.length; i++) cells.push(cellToString(values[i]).trim());
    }
    if (cells.some((c) => c !== '')) rows.push(cells);
  });
  return rows;
}

function isXlsxFile(fileName?: string, content?: string): boolean {
  if (fileName && /\.(xlsx|xlsm)$/i.test(fileName)) return true;
  // sniff base64 of a zip/xlsx: starts with "UEs" (PK)
  if (content && content.trimStart().startsWith('UEs')) return true;
  return false;
}

export async function parseMemberImport(content: string, fileName?: string): Promise<ParsedMemberImport> {
  let table: string[][];
  try {
    table = isXlsxFile(fileName, content) ? await parseXlsx(content) : parseCsv(content);
  } catch {
    return { errors: ['No se pudo leer el archivo. Verificá que sea un CSV o Excel (.xlsx) válido.'], rows: [] };
  }
  if (table.length === 0) return { errors: ['El archivo está vacío'], rows: [] };

  const headers = table[0].map(normalizeHeader);
  const columns: Partial<MemberImportColumns> = {};
  const errors: string[] = [];

  headers.forEach((header, index) => {
    const field = HEADER_ALIASES[header];
    if (!field) return;
    if (columns[field] !== undefined) {
      errors.push(`La columna "${header}" está repetida`);
      return;
    }
    columns[field] = index;
  });

  if (columns.firstName === undefined || columns.lastName === undefined) {
    errors.push('Faltan las columnas obligatorias: nombre y apellido');
  }
  if (errors.length > 0) return { errors, rows: [] };

  const rows: MemberImportRow[] = [];

  for (let index = 1; index < table.length; index += 1) {
    const cells = table[index];
    const value = (column: keyof MemberImportColumns): string => {
      const position = columns[column];
      return position === undefined ? '' : (cells[position] ?? '').trim();
    };

    const rowErrors: string[] = [];
    const rawBirthDate = value('birthDate');
    const birthDate = rawBirthDate ? normalizeImportDate(rawBirthDate) : null;
    if (rawBirthDate && !birthDate) rowErrors.push(`Fecha de nacimiento inválida: ${rawBirthDate}`);

    const rawStart = value('membershipStartsOn');
    const rawEnd = value('membershipEndsOn');
    const membershipStartsOn = rawStart ? normalizeImportDate(rawStart) : null;
    const membershipEndsOn = rawEnd ? normalizeImportDate(rawEnd) : null;
    if (rawStart && !membershipStartsOn) rowErrors.push(`Fecha de inicio de cuota inválida: ${rawStart}`);
    if (rawEnd && !membershipEndsOn) rowErrors.push(`Fecha de fin de cuota inválida: ${rawEnd}`);
    if (membershipStartsOn && membershipEndsOn && membershipEndsOn < membershipStartsOn) {
      rowErrors.push('La fecha de fin de cuota no puede ser anterior al inicio');
    }

    const planName = emptyToNull(value('planName'));
    const hasMembership = Boolean(planName || membershipStartsOn || membershipEndsOn);
    if (hasMembership && (!planName || !membershipStartsOn || !membershipEndsOn)) {
      rowErrors.push('Para importar una cuota completá plan, cuota_inicio y cuota_fin');
    }

    const status = normalizeStatus(value('status'));
    if ('error' in status) rowErrors.push(status.error);

    const parsed = importRowSchema.safeParse({
      firstName: value('firstName'),
      lastName: value('lastName'),
      dni: value('dni'),
      birthDate,
      phone: value('phone'),
      email: value('email'),
      address: value('address'),
      emergencyName: value('emergencyName'),
      emergencyPhone: value('emergencyPhone'),
      notes: value('notes'),
      status: 'status' in status ? status.status : 'active',
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? 'fila');
        rowErrors.push(`${field}: ${issue.message}`);
      }
    }

    rows.push({
      rowNumber: index + 1,
      input: parsed.success
        ? parsed.data
        : {
            firstName: value('firstName'),
            lastName: value('lastName'),
            dni: value('dni'),
            birthDate: null,
            phone: value('phone'),
            email: value('email'),
            address: value('address'),
            emergencyName: value('emergencyName'),
            emergencyPhone: value('emergencyPhone'),
            notes: value('notes'),
            status: 'active',
          },
      planName,
      membershipStartsOn,
      membershipEndsOn,
      errors: rowErrors,
    });
  }

  return { errors: [], rows };
}
