-- Calculador de meta (/management, aba Meta): painel atual e fechamentos diários.
-- Requer os helpers `public.is_admin()` e `public.current_user_store_id()`
-- criados em `20261003000400_management_rls.sql`.

-- ------------------------------------------------------------ painel por loja
create table if not exists public.meta_panels (
  store_id uuid primary key references public.stores (id) on delete cascade,
  monthly_goal numeric(14, 2) not null default 0 check (monthly_goal >= 0),
  sellers integer not null default 1 check (sellers >= 1),
  considered_days integer not null default 22 check (considered_days >= 1),
  daily_revenue jsonb not null default '[]'::jsonb
    check (jsonb_typeof(daily_revenue) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid()
);

-- ------------------------------------------------------ fechamentos por loja/dia
create table if not exists public.meta_closings (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  closing_date date not null,
  monthly_goal numeric(14, 2) not null default 0 check (monthly_goal >= 0),
  sellers integer not null default 1 check (sellers >= 1),
  considered_days integer not null default 22 check (considered_days >= 1),
  daily_revenue jsonb not null default '[]'::jsonb
    check (jsonb_typeof(daily_revenue) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  constraint meta_closings_store_date_unique unique (store_id, closing_date)
);

create index if not exists meta_closings_store_date_idx
  on public.meta_closings (store_id, closing_date desc);

-- ------------------------------------------------------------------ auditoria
create or replace function public.touch_meta_audit()
returns trigger
language plpgsql
as $$
begin
  new.updated_by = auth.uid();
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists meta_panels_touch_audit on public.meta_panels;
create trigger meta_panels_touch_audit
  before update on public.meta_panels
  for each row execute function public.touch_meta_audit();

drop trigger if exists meta_closings_touch_audit on public.meta_closings;
create trigger meta_closings_touch_audit
  before update on public.meta_closings
  for each row execute function public.touch_meta_audit();

-- ---------------------------------------------------------------------- RLS
alter table public.meta_panels enable row level security;
alter table public.meta_closings enable row level security;

drop policy if exists "meta_panels leitura autenticada" on public.meta_panels;
drop policy if exists "meta_panels escrita autenticada" on public.meta_panels;
drop policy if exists "meta_panels atualizacao autenticada" on public.meta_panels;
drop policy if exists "meta_panels exclusao autenticada" on public.meta_panels;

create policy "meta_panels leitura autenticada" on public.meta_panels
  for select to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_panels escrita autenticada" on public.meta_panels
  for insert to authenticated
  with check (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_panels atualizacao autenticada" on public.meta_panels
  for update to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id())
  with check (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_panels exclusao autenticada" on public.meta_panels
  for delete to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id());

drop policy if exists "meta_closings leitura autenticada" on public.meta_closings;
drop policy if exists "meta_closings escrita autenticada" on public.meta_closings;
drop policy if exists "meta_closings atualizacao autenticada" on public.meta_closings;
drop policy if exists "meta_closings exclusao autenticada" on public.meta_closings;

create policy "meta_closings leitura autenticada" on public.meta_closings
  for select to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_closings escrita autenticada" on public.meta_closings
  for insert to authenticated
  with check (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_closings atualizacao autenticada" on public.meta_closings
  for update to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id())
  with check (public.is_admin() or store_id = public.current_user_store_id());

create policy "meta_closings exclusao autenticada" on public.meta_closings
  for delete to authenticated
  using (public.is_admin() or store_id = public.current_user_store_id());
