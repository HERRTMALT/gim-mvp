import type { Request, Response } from 'express';
import {
  adminCreateSchema,
  adminUpdateSchema,
  gymCreateSchema,
  gymStatusSchemaInput,
  gymUpdateSchema,
  paymentInfoSchema,
  subscriptionPaymentSchema,
  subscriptionPaymentUpdateSchema,
  subscriptionPaymentVoidSchema,
} from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import {
  addAdmin,
  addGym,
  addPayment,
  changeGymStatus,
  editAdmin,
  editGym,
  getAdmins,
  getGyms,
  getPaymentInfo,
  getPayments,
  removeAdmin,
  runBillingNow,
  removeGym,
  setPaymentInfo,
  editPayment,
  voidGymPayment,
} from './service';

export async function gyms(_request: Request, response: Response): Promise<void> {
  response.json({ gyms: await getGyms() });
}

export async function createGym(request: Request, response: Response): Promise<void> {
  const input = parseBody(gymCreateSchema, request.body);
  response.status(201).json({ gym: await addGym(input, request.actor!.id) });
}

export async function updateGym(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'gimnasio');
  const input = parseBody(gymUpdateSchema, request.body);
  response.json({ gym: await editGym(id, input, request.actor!.id) });
}

export async function setGymStatus(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'gimnasio');
  const input = parseBody(gymStatusSchemaInput, request.body);
  response.json({ gym: await changeGymStatus(id, input, request.actor!.id) });
}

export async function runBilling(request: Request, response: Response): Promise<void> {
  response.json(await runBillingNow(request.actor!.id));
}

export async function getPaymentInfoHandler(_request: Request, response: Response): Promise<void> {
  response.json(await getPaymentInfo());
}

export async function putPaymentInfoHandler(request: Request, response: Response): Promise<void> {
  const input = parseBody(paymentInfoSchema, request.body);
  response.json(await setPaymentInfo(input, request.actor!.id));
}

export async function admins(_request: Request, response: Response): Promise<void> {
  response.json({ admins: await getAdmins() });
}

export async function createAdmin(request: Request, response: Response): Promise<void> {
  const input = parseBody(adminCreateSchema, request.body);
  response.status(201).json({ admin: await addAdmin(input, request.actor!.id) });
}

export async function updateAdmin(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'admin');
  const input = parseBody(adminUpdateSchema, request.body);
  response.json({ admin: await editAdmin(id, input, request.actor!.id) });
}

export async function payments(request: Request, response: Response): Promise<void> {
  const gymId = parseId(request.params.id, 'gimnasio');
  response.json({ payments: await getPayments(gymId) });
}

export async function createPayment(request: Request, response: Response): Promise<void> {
  const gymId = parseId(request.params.id, 'gimnasio');
  const input = parseBody(subscriptionPaymentSchema, request.body);
  response.status(201).json({ payment: await addPayment(gymId, input, request.actor!.id) });
}

export async function updatePayment(request: Request, response: Response): Promise<void> {
  const gymId = parseId(request.params.id, 'gimnasio');
  const paymentId = parseId(request.params.paymentId, 'pago');
  const input = parseBody(subscriptionPaymentUpdateSchema, request.body);
  response.json({ payment: await editPayment(gymId, paymentId, input, request.actor!.id) });
}

export async function voidPayment(request: Request, response: Response): Promise<void> {
  const gymId = parseId(request.params.id, 'gimnasio');
  const paymentId = parseId(request.params.paymentId, 'pago');
  const input = parseBody(subscriptionPaymentVoidSchema, request.body);
  response.json({ payment: await voidGymPayment(gymId, paymentId, input, request.actor!.id) });
}

export async function deleteAdmin(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'admin');
  response.json(await removeAdmin(id, request.actor!.id));
}

export async function deleteGym(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'gimnasio');
  response.json(await removeGym(id, request.actor!.id));
}
