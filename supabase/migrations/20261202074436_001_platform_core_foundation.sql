-- Baseline schema for the corporate platform.
-- The initial owner identity is provisioned separately through Supabase Auth.

create table if not exists public.platform_company (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  display_name text not null,
  legal_form text,
  jurisdiction text not null default 'AO',
  base_currency char(3) not null default 'AOA',
  timezone text not null default 'Africa/Luanda',
  website_url text,
  company_status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_company_singleton
    check (id = '00000000-0000-4000-8000-000000000001'::uuid),
  constraint platform_company_company_status_check
    check (company_status in ('active','inactive','suspended'))
);

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_admins_role_check
    check (role in ('owner','admin','support','auditor')),
  constraint platform_admins_status_check
    check (status in ('active','suspended'))
);

create table if not exists public.platform_products (
  id uuid primary key default gen_random_uuid(),
  product_key text not null unique,
  name text not null,
  slug text not null unique,
  category text,
  description text,
  lifecycle_status text not null default 'development',
  website_url text,
  repository_url text,
  supabase_project_ref text,
  launched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_products_lifecycle_status_check
    check (lifecycle_status in ('planning','development','operational','maintenance','retired'))
);

create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  outcome text not null default 'success',
  metadata jsonb not null default '{}'::jsonb,
  correlation_id uuid,
  created_at timestamptz not null default now(),
  constraint platform_audit_logs_outcome_check
    check (outcome in ('success','failure','blocked'))
);

create index if not exists platform_admins_status_role_idx
  on public.platform_admins(status, role);
create index if not exists platform_audit_logs_actor_created_idx
  on public.platform_audit_logs(actor_user_id, created_at desc);
create index if not exists platform_audit_logs_created_at_idx
  on public.platform_audit_logs(created_at desc);
create index if not exists platform_audit_logs_resource_idx
  on public.platform_audit_logs(resource_type, resource_id);
create index if not exists platform_products_status_idx
  on public.platform_products(lifecycle_status);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger platform_company_set_updated_at
before update on public.platform_company
for each row execute function public.set_updated_at();

create trigger platform_admins_set_updated_at
before update on public.platform_admins
for each row execute function public.set_updated_at();

create trigger platform_products_set_updated_at
before update on public.platform_products
for each row execute function public.set_updated_at();

alter table public.platform_company enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_products enable row level security;
alter table public.platform_audit_logs enable row level security;

create policy platform_admins_read_own_active_record
on public.platform_admins
for select
to authenticated
using (user_id = (select auth.uid()) and status = 'active');

create policy platform_company_read_by_active_platform_admins
on public.platform_company
for select
to authenticated
using (
  exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid()) and pa.status = 'active'
  )
);

create policy platform_products_read_by_active_platform_admins
on public.platform_products
for select
to authenticated
using (
  exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid()) and pa.status = 'active'
  )
);

create policy platform_audit_logs_read_by_admins_and_auditors
on public.platform_audit_logs
for select
to authenticated
using (
  exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.status = 'active'
      and pa.role in ('owner','admin','auditor')
  )
);

grant select on public.platform_company to authenticated;
grant select on public.platform_admins to authenticated;
grant select on public.platform_products to authenticated;
grant select on public.platform_audit_logs to authenticated;

revoke all on public.platform_company from anon;
revoke all on public.platform_admins from anon;
revoke all on public.platform_products from anon;
revoke all on public.platform_audit_logs from anon;

insert into public.platform_company (
  id, legal_name, display_name, legal_form, jurisdiction,
  base_currency, timezone, company_status
)
values (
  '00000000-0000-4000-8000-000000000001',
  'Magestade Pura Digital (SU), LDA',
  'Magestade Pura Digital',
  'Sociedade Unipessoal por Quotas',
  'AO',
  'AOA',
  'Africa/Luanda',
  'active'
)
on conflict (id) do update
set legal_name = excluded.legal_name,
    display_name = excluded.display_name,
    legal_form = excluded.legal_form,
    jurisdiction = excluded.jurisdiction,
    base_currency = excluded.base_currency,
    timezone = excluded.timezone,
    company_status = excluded.company_status;
