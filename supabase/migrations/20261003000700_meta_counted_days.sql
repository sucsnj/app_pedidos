-- Calculador de meta: dias contados (0 = usa a quantidade de lançamentos).
alter table public.meta_panels
  add column if not exists counted_days integer not null default 0
  check (counted_days >= 0);

alter table public.meta_closings
  add column if not exists counted_days integer not null default 0
  check (counted_days >= 0);
