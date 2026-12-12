import type { Request, Response } from 'express';
import { memberImportSchema } from '../../../shared/schemas';
import { ValidationError } from '../../shared/errors';
import { parseBody } from '../../shared/validation';
import {
  EXPORT_ENTITIES,
  exportData,
  importMembers,
  type ExportEntity,
  type ExportFormat,
} from './service';

export async function exportEntity(request: Request, response: Response): Promise<void> {
  const entity = request.params.entity;
  if (!EXPORT_ENTITIES.includes(entity as ExportEntity)) {
    throw new ValidationError('Entidad de exportación no válida');
  }

  const rawFormat = typeof request.query.format === 'string' ? request.query.format : 'csv';
  if (rawFormat !== 'csv' && rawFormat !== 'json') {
    throw new ValidationError('Formato no válido: usá csv o json');
  }

  const result = await exportData(entity as ExportEntity, rawFormat as ExportFormat, request.actor!);
  response.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);

  if (result.format === 'csv') {
    response.type('text/csv; charset=utf-8').send(`\uFEFF${result.body as string}`);
    return;
  }

  response.json(result.body);
}

export async function importMembersHandler(request: Request, response: Response): Promise<void> {
  const input = parseBody(memberImportSchema, request.body);
  response.json(await importMembers(input.content, input.dryRun, request.actor!));
}
