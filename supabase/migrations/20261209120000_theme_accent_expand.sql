-- Expand theme catalog. Keep existing values valid.
alter table public.gyms drop constraint if exists gyms_theme_accent_check;
alter table public.gyms
  add constraint gyms_theme_accent_check
  check (theme_accent in ('emerald','teal','cyan','blue','indigo','violet','rose','orange','amber','slate'));
