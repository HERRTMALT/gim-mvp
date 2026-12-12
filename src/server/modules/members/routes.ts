import { Router } from 'express';
import {
  archiveMember,
  createMember,
  createMembership,
  deleteHealth,
  exportHealth,
  getMember,
  listMembers,
  updateMember,
} from './controller';

export const membersRouter = Router();

membersRouter.get('/', listMembers);
membersRouter.post('/', createMember);
membersRouter.get('/:id', getMember);
membersRouter.patch('/:id', updateMember);
membersRouter.post('/:id/archive', archiveMember);
membersRouter.post('/:id/memberships', createMembership);
membersRouter.get('/:id/health/export', exportHealth);
membersRouter.delete('/:id/health', deleteHealth);
