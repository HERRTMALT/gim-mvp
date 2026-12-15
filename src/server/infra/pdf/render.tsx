import { renderToBuffer } from '@react-pdf/renderer';
import type { Member, Routine } from '../../../shared/types';
import { RoutineDocument } from './RoutineDocument';

export async function renderRoutinePdf(routine: Routine, member: Member, gymName: string): Promise<Buffer> {
  return renderToBuffer(<RoutineDocument routine={routine} member={member} gymName={gymName} />);
}
