-- Endurece la función de updated_at para que no dependa del search_path del rol.
-- Aplicado en el proyecto qtqvleqsntbjnynvbqwe como migración
-- "harden_set_updated_at_search_path" el 2026-12-04.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
