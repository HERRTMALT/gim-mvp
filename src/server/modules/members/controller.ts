import type { Request, Response } from 'express';
import {
  memberInputSchema,
  memberMergeSchema,
  memberUpdateSchema,
  membershipInputSchema,
  membershipVoidSchema,
} from '../../../shared/schemas';
import { MEMBER_STATUSES, type MemberStatus } from '../../../shared/types';
import { parseBody, parseId } from '../../shared/validation';
import {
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
  const query = typeof request.query.q === 'string' ? request.query.q : '';
  const statusValue = typeof request.query.status === 'string' ? request.query.status : undefined;
  const status =
    statusValue && MEMBER_STATUSES.includes(statusValue as MemberStatus)
      ? (statusValue as MemberStatus)
      : undefined;
  response.json({ members: await searchMembers(query, status) });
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
