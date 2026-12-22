/**
 * Parser y serializador CSV mínimo (RFC 4180) sin dependencias.
 *
 * Soporta comas, punto y coma o tabulaciones, campos entrecomillados,
 * comillas escapadas y saltos de línea dentro de un campo.
 */

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = -1;

  for (const candidate of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let index = 0; index < firstLine.length; index += 1) {
      const char = firstLine[index];
      if (char === '"') {
        if (inQuotes && firstLine[index + 1] === '"') index += 1;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && char === candidate) {
        count += 1;
      }
    }
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }

  return best;
}

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index];

    if (inQuotes) {
      if (char === '"') {
        if (clean[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

/**
 * Evita inyección de fórmulas al abrir el CSV en Excel/LibreOffice: un valor de
 * texto que empieza con =, +, -, @ (o tab/CR) se neutraliza con un apóstrofe.
 * Los números no se tocan porque un guion inicial es un signo válido.
 */
function neutralizeFormula(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'string' && /^[\t\r ]*[=+\-@]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function escapeCell(value: string | number | null | undefined): string {
  const text = neutralizeFormula(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  return [headers, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\r\n')
    .concat('\r\n');
}
