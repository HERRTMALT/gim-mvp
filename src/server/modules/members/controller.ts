import type { Request, Response } from 'express';
import {
  memberInputSchema,
  memberUpdateSchema,
  membershipInputSchema,
} from '../../../shared/schemas';
import { MEMBER_STATUSES, type MemberStatus } from '../../../shared/types';
import { parseBody, parseId } from '../../shared/validation';
import {
  addMember,
  addMembership,
  editMember,
  exportMemberHealth,
  getMemberWithHistory,
  removeMember,
  removeMemberHealth,
  searchMembers,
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
