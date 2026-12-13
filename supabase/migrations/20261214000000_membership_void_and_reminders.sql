-- Anulación de cuotas (I12) y recordatorios de vencimiento (I14).
-- La cuota anulada no se borra: conserva su historial y guarda motivo/actor.
alter table public.memberships
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by bigint references public.users(id) on delete set null,
  add column if not exists cancel_reason text not null default '';

-- Frecuencia del recordatorio por gimnasio: avisa N días antes del vencimiento.
alter table public.gyms
  add column if not exists reminders_enabled boolean not null default true,
  add column if not exists reminder_days_before integer not null default 3;

alter table public.gyms drop constraint if exists gyms_reminder_days_before_check;
alter table public.gyms add constraint gyms_reminder_days_before_check
  check (reminder_days_before between 1 and 30);

create index if not exists memberships_gym_status_end_idx
  on public.memberships (gym_id, status, ends_on);
