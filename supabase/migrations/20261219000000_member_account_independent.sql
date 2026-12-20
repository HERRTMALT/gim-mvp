-- Cuenta de socio independiente del gimnasio.
-- 1) Un usuario `member` puede existir sin gimnasio (gym_id y member_id nulos)
--    para elegir después a qué gimnasio unirse.
-- 2) El perfil de cuenta vive en `users` y se copia de `members` para las
--    cuentas existentes. El historial de cada gimnasio sigue en `members`.

alter table public.users
  add column if not exists first_name text not null default '',
  add column if not exists last_name text not null default '',
  add column if not exists dni text not null default '',
  add column if not exists phone text not null default '';

-- Backfill idempotente desde la ficha del socio actual.
update public.users u
set first_name = m.first_name,
    last_name = m.last_name,
    dni = m.dni,
    phone = m.phone
from public.members m
where u.role = 'member'
  and u.member_id = m.id
  and u.gym_id = m.gym_id
  and (
    u.first_name = ''
    or u.last_name = ''
    or u.dni = ''
    or u.phone = ''
  );

alter table public.users drop constraint if exists users_role_gym_check;
alter table public.users add constraint users_role_gym_check check (
  (role = 'super_admin' and gym_id is null and member_id is null)
  or (role = 'admin' and gym_id is not null and member_id is null)
  or (
    role = 'member'
    and (
      (gym_id is null and member_id is null)
      or (gym_id is not null and member_id is not null)
    )
  )
);
