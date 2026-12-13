-- Calculador de meta: bônus (soma no total vendido, sem contar como dia).
alter table public.meta_panels
  add column if not exists bonus_revenue jsonb not null default '[]'::jsonb
  check (jsonb_typeof(bonus_revenue) = 'array');

alter table public.meta_closings
  add column if not exists bonus_revenue jsonb not null default '[]'::jsonb
  check (jsonb_typeof(bonus_revenue) = 'array');
