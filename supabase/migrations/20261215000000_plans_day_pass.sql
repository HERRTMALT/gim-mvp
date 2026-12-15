-- Permite planes de 1 y 2 días (pase por día y plan semanal corto).
alter table public.plans drop constraint if exists plans_days_per_week_check;
alter table public.plans
  add constraint plans_days_per_week_check check (days_per_week in (1, 2, 3, 4, 5));

insert into public.plans (gym_id, name, days_per_week, price_cents)
select g.id, 'Pase por día', 1, 5000
from public.gyms g
where not exists (
  select 1 from public.plans p where p.gym_id = g.id and p.days_per_week = 1
);

insert into public.plans (gym_id, name, days_per_week, price_cents)
select g.id, 'Plan 2 días', 2, 25000
from public.gyms g
where not exists (
  select 1 from public.plans p where p.gym_id = g.id and p.days_per_week = 2
);
