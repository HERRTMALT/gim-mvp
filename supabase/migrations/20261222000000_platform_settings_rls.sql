-- platform_settings se creó sin RLS; el resto de las tablas lo tiene activado
-- para bloquear el acceso por la Data API de Supabase. El backend entra con la
-- conexión directa de Postgres (rol owner), que no pasa por RLS.
alter table public.platform_settings enable row level security;
