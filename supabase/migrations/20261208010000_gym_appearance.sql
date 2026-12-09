-- Apariencia compartida del gimnasio: la ven el gim-admin y sus socios.
-- El modo claro/oscuro, el contraste y el tamaño de texto quedan por
-- dispositivo; acá guardamos solo lo que es identidad del gimnasio.
alter table public.gyms
  add column if not exists theme_accent text not null default 'emerald'
    check (theme_accent in ('emerald', 'blue', 'violet', 'amber', 'teal')),
  add column if not exists admin_display_name text not null default '';
