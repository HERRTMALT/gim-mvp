-- Contadores de rate limit compartidos entre instancias serverless.
create table if not exists public.rate_limit_counters (
  key text primary key,
  total_hits integer not null default 0,
  reset_at timestamptz not null
);

alter table public.rate_limit_counters enable row level security;
