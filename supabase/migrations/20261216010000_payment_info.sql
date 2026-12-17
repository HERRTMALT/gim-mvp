-- B6: datos de pago por transferencia (informativo, sin cobro automático).
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS payment_alias text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_cbu text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_holder text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_notes text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payment_alias text NOT NULL DEFAULT '',
  payment_cbu text NOT NULL DEFAULT '',
  payment_holder text NOT NULL DEFAULT '',
  payment_notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
