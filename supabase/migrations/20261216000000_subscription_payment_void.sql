-- B6: anulación controlada de pagos de suscripción (conciliación).
ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS voided_at timestamptz,
  ADD COLUMN IF NOT EXISTS voided_by bigint REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS void_reason text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS subscription_payments_gym_active_idx
  ON public.subscription_payments (gym_id, period_end DESC)
  WHERE voided_at IS NULL;
