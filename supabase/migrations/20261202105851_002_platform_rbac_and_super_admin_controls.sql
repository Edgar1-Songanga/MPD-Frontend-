create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;

create table if not exists public.platform_permissions (
  permission_key text primary key,
  resource text not null,
  action text not null,
  description text not null,
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now(),
  constraint platform_permissions_key_format check (permission_key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  constraint platform_permissions_resource_action_unique unique (resource, action)
);

create table if not exists public.platform_role_permissions (
  role text not null,
  permission_key text not null references public.platform_permissions(permission_key) on delete restrict,
  created_at timestamptz not null default now(),
  constraint platform_role_permissions_role_check check (role in ('owner','admin','support','auditor')),
  primary key (role, permission_key)
);

alter table public.platform_admins
  add column if not exists created_by uuid references auth.users(id) on delete set null;

create index if not exists platform_admins_role_status_idx
  on public.platform_admins(role, status);
create index if not exists platform_role_permissions_permission_idx
  on public.platform_role_permissions(permission_key);

insert into public.platform_permissions
  (permission_key, resource, action, description, is_sensitive)
values
  ('platform.dashboard.read','platform.dashboard','read','View the platform control dashboard',false),
  ('platform.company.read','platform.company','read','View institutional platform settings',false),
  ('platform.company.update','platform.company','update','Update institutional platform settings',true),
  ('platform.admins.read','platform.admins','read','View platform administrator accounts',true),
  ('platform.admins.create','platform.admins','create','Invite and register platform administrators',true),
  ('platform.admins.update','platform.admins','update','Change administrator roles and status',true),
  ('platform.admins.delete','platform.admins','delete','Remove platform administrator access',true),
  ('platform.permissions.read','platform.permissions','read','View the role and permission catalogue',false),
  ('platform.permissions.manage','platform.permissions','manage','Manage role permission assignments',true),
  ('platform.audit.read','platform.audit','read','View immutable platform audit records',true),
  ('platform.operations.read','platform.operations','read','View operational activity and status',false),
  ('platform.operations.manage','platform.operations','manage','Control approved platform operations',true),
  ('platform.integrations.read','platform.integrations','read','View integration configurations and status',false),
  ('platform.integrations.manage','platform.integrations','manage','Manage platform integrations',true),
  ('platform.settings.read','platform.settings','read','View platform configuration',false),
  ('platform.settings.manage','platform.settings','manage','Change platform configuration',true),
  ('platform.security.read','platform.security','read','View security posture and access events',true),
  ('platform.security.manage','platform.security','manage','Manage security controls',true)
on conflict (permission_key) do update
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
on conflict do nothing;

insert into public.platform_role_permissions(role, permission_key)
values
  ('admin','platform.dashboard.read'),
  ('admin','platform.company.read'),
  ('admin','platform.admins.read'),
  ('admin','platform.permissions.read'),
  ('admin','platform.audit.read'),
  ('admin','platform.operations.read'),
  ('admin','platform.operations.manage'),
  ('admin','platform.integrations.read'),
  ('admin','platform.integrations.manage'),
  ('admin','platform.settings.read'),
  ('admin','platform.security.read'),
  ('support','platform.dashboard.read'),
  ('support','platform.operations.read'),
  ('support','platform.integrations.read'),
  ('auditor','platform.dashboard.read'),
  ('auditor','platform.audit.read'),
  ('auditor','platform.security.read')
on conflict do nothing;

create or replace function private.current_platform_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select pa.role
  from public.platform_admins as pa
  where pa.user_id = (select auth.uid())
    and pa.status = 'active'
  limit 1
$$;

create or replace function private.has_platform_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins as pa
    join public.platform_role_permissions as rp
      on rp.role = pa.role
    where pa.user_id = (select auth.uid())
      and pa.status = 'active'
      and rp.permission_key = required_permission
  )
$$;

revoke all on function private.current_platform_role() from public, anon;
revoke all on function private.has_platform_permission(text) from public, anon;
grant execute on function private.current_platform_role() to authenticated;
grant execute on function private.has_platform_permission(text) to authenticated;

create or replace function private.prevent_last_active_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_owner_count integer;
begin
  if tg_op = 'DELETE' then
    if old.role = 'owner' and old.status = 'active' then
      select count(*) into active_owner_count
      from public.platform_admins
      where role = 'owner' and status = 'active';

      if active_owner_count <= 1 then
        raise exception 'The last active platform owner cannot be removed';
      end if;
    end if;
    return old;
  end if;

  if old.role = 'owner'
     and old.status = 'active'
     and (new.role <> 'owner' or new.status <> 'active') then
    select count(*) into active_owner_count
    from public.platform_admins
    where role = 'owner' and status = 'active';

    if active_owner_count <= 1 then
      raise exception 'The last active platform owner cannot be demoted or suspended';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_last_active_owner_removal() from public, anon, authenticated;

drop trigger if exists platform_admins_protect_last_owner on public.platform_admins;
create trigger platform_admins_protect_last_owner
before update or delete on public.platform_admins
for each row execute function private.prevent_last_active_owner_removal();

alter table public.platform_permissions enable row level security;
alter table public.platform_role_permissions enable row level security;

drop policy if exists platform_admins_read_own_active_record on public.platform_admins;
create policy platform_admins_read_with_permission
on public.platform_admins
for select
to authenticated
using (
  user_id = (select auth.uid())
  or private.has_platform_permission('platform.admins.read')
);

create policy platform_admins_insert_with_permission
on public.platform_admins
for insert
to authenticated
with check (private.has_platform_permission('platform.admins.create'));

create policy platform_admins_update_with_permission
on public.platform_admins
for update
to authenticated
using (private.has_platform_permission('platform.admins.update'))
with check (private.has_platform_permission('platform.admins.update'));

create policy platform_admins_delete_with_permission
on public.platform_admins
for delete
to authenticated
using (private.has_platform_permission('platform.admins.delete'));

drop policy if exists platform_audit_logs_read_by_admins_and_auditors on public.platform_audit_logs;
create policy platform_audit_logs_read_with_permission
on public.platform_audit_logs
for select
to authenticated
using (private.has_platform_permission('platform.audit.read'));

drop policy if exists platform_company_read_by_active_platform_admins on public.platform_company;
create policy platform_company_read_with_permission
on public.platform_company
for select
to authenticated
using (private.has_platform_permission('platform.company.read'));

create policy platform_company_update_with_permission
on public.platform_company
for update
to authenticated
using (private.has_platform_permission('platform.company.update'))
with check (private.has_platform_permission('platform.company.update'));

create policy platform_permissions_read_by_active_admins
on public.platform_permissions
for select
to authenticated
using (private.current_platform_role() is not null);

create policy platform_role_permissions_read_by_active_admins
on public.platform_role_permissions
for select
to authenticated
using (private.current_platform_role() is not null);

grant select on public.platform_permissions to authenticated;
grant select on public.platform_role_permissions to authenticated;
grant select, insert, delete on public.platform_admins to authenticated;
grant update (role, status) on public.platform_admins to authenticated;
grant update (legal_name, display_name, legal_form, jurisdiction, base_currency, timezone, website_url, company_status)
  on public.platform_company to authenticated;
grant select on public.platform_audit_logs to authenticated;
