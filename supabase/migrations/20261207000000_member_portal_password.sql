-- Contraseña única que el gim-admin define para validar el alta de socios.
alter table public.gyms
  add column if not exists member_portal_password_hash text not null default '';
