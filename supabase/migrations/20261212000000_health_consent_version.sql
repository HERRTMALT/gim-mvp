-- Versionado explícito del consentimiento de datos de salud.
alter table public.member_health
  add column if not exists consent_version text;

comment on column public.member_health.consent_version is
  'Versión del texto de consentimiento firmado por el socio; null si no hay consentimiento vigente.';
