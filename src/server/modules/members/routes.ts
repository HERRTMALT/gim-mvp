import { Router } from 'express';
import {
  archiveMember,
  createMember,
  createMemberDayPass,
  createMembership,
  createQuickDayPass,
  deleteHealth,
  exportHealth,
  getMember,
  listDuplicates,
  listMembers,
  mergeMemberHandler,
  updateMember,
  voidMembership,
} from './controller';

export const membersRouter = Router();

membersRouter.get('/', listMembers);
membersRouter.post('/', createMember);
membersRouter.post('/quick-day-pass', createQuickDayPass);
membersRouter.get('/:id', getMember);
membersRouter.patch('/:id', updateMember);
membersRouter.post('/:id/archive', archiveMember);
membersRouter.post('/:id/day-pass', createMemberDayPass);
membersRouter.post('/:id/memberships', createMembership);
membersRouter.post('/:id/memberships/:membershipId/void', voidMembership);
membersRouter.get('/:id/duplicates', listDuplicates);
membersRouter.post('/:id/merge', mergeMemberHandler);
membersRouter.get('/:id/health/export', exportHealth);
membersRouter.delete('/:id/health', deleteHealth);
