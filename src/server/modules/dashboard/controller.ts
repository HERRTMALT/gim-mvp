import type { Request, Response } from 'express';
import { getDashboardData } from './service';

export async function getDashboard(_request: Request, response: Response): Promise<void> {
  response.json(await getDashboardData());
}
