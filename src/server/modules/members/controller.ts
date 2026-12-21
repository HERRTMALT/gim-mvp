import type { Request, Response } from 'express';
import {
  memberDayPassSchema,
  memberInputSchema,
  memberMergeSchema,
  memberUpdateSchema,
  membersQuerySchema,
  membershipInputSchema,
  membershipVoidSchema,
} from '../../../shared/schemas';
import { parseBody, parseId, parseQuery } from '../../shared/validation';
import {
  addDayPassForMember,
  addMember,
  addMembership,
  addQuickDayPass,
  editMember,
  exportMemberHealth,
  findMemberDuplicates,
  getMemberWithHistory,
  mergeMember,
  removeMember,
  removeMemberHealth,
  searchMembers,
  voidMembershipOfMember,
} from './service';

export async function listMembers(request: Request, response: Response): Promise<void> {
  const query = parseQuery(membersQuerySchema, request.query);
  const page = await searchMembers(query);
  response.json({
    members: page.items,
    total: page.total,
    limit: query.limit,
    offset: query.offset,
  });
}

export async function createMember(request: Request, response: Response): Promise<void> {
  const input = parseBody(memberInputSchema, request.body);
  response.status(201).json(await addMember(input));
}

export async function getMember(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  response.json(await getMemberWithHistory(id));
}

export async function updateMember(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const input = parseBody(memberUpdateSchema, request.body);
  response.json(await editMember(id, input));
}

export async function archiveMember(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  await removeMember(id);
  response.json({ ok: true });
}

export async function createMembership(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const input = parseBody(membershipInputSchema, request.body);
  response.status(201).json(await addMembership(id, input));
}

export async function createQuickDayPass(request: Request, response: Response): Promise<void> {
  const input = parseBody((await import('../../../shared/schemas')).quickDayPassSchema, request.body);
  response.status(201).json(await addQuickDayPass(input));
}

export async function createMemberDayPass(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const input = parseBody(memberDayPassSchema, request.body);
  response.status(201).json(await addDayPassForMember(id, input));
}

export async function exportHealth(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const data = await exportMemberHealth(id, request.actor!);
  response.setHeader('Content-Disposition', `attachment; filename="salud-socio-${id}.json"`);
  response.json(data);
}

export async function deleteHealth(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  await removeMemberHealth(id, request.actor!);
  response.json({ ok: true });
}

export async function listDuplicates(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  response.json({ members: await findMemberDuplicates(id) });
}

export async function mergeMemberHandler(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const input = parseBody(memberMergeSchema, request.body);
  response.json(await mergeMember(id, input.sourceMemberId, request.actor!));
}

export async function voidMembership(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const membershipId = parseId(request.params.membershipId, 'ID de cuota');
  const input = parseBody(membershipVoidSchema, request.body);
  response.json(await voidMembershipOfMember(id, membershipId, input, request.actor!));
}
