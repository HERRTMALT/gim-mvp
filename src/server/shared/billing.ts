/** Regla única de licencia/cobro de gimnasio (B6). */
export type GymBillingInput = {
  status: 'trial' | 'active' | 'suspended';
  monthly_price_cents: number;
  paid_until: string | Date | null;
  grace_days: number;
};

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDateOnly(d);
}

function isoDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toIsoDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  return isoDateOnly(value);
}

export type BillingState = 'none' | 'ok' | 'due_soon' | 'grace' | 'over_grace';

export function billingState(gym: GymBillingInput, today: string): BillingState {
  const paidUntil = toIsoDate(gym.paid_until);
  if (!paidUntil || gym.monthly_price_cents <= 0) return 'none';
  const graceEnd = addDaysIso(paidUntil, gym.grace_days);
  if (today > graceEnd) return 'over_grace';
  if (today > paidUntil) return 'grace';
  const dueIn = Math.round(
    (new Date(`${paidUntil}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000,
  );
  if (dueIn <= 3) return 'due_soon';
  return 'ok';
}

/** true = el gimnasio puede usarse (licencia vigente o sin cobro configurado). */
export function gymAccessAllowed(gym: GymBillingInput, today: string): boolean {
  if (gym.status === 'suspended') return false;
  const state = billingState(gym, today);
  return state !== 'over_grace';
}

export function gymAccessBlockedReason(gym: GymBillingInput, today: string): string | null {
  if (gym.status === 'suspended') return 'El gimnasio está suspendido';
  if (billingState(gym, today) === 'over_grace') {
    return 'La licencia del gimnasio venció. Registrá un pago para reactivar el acceso.';
  }
  return null;
}
