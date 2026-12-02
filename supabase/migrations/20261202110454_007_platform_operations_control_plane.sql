insert into public.platform_permissions
  (permission_key, resource, action, description, is_sensitive)
values
  ('workforce.read','workforce','read','View workforce records and activity',false),
  ('workforce.manage','workforce','manage','Create and manage workforce records',true),
  ('academy.read','academy','read','View learning and development records',false),
  ('academy.manage','academy','manage','Manage learning and development records',true),
  ('billing.read','billing','read','View billing and financial records',true),
  ('billing.manage','billing','manage','Manage billing and financial operations',true),
  ('incidents.read','incidents','read','View incident records and investigations',false),
  ('incidents.manage','incidents','manage','Manage incident records and resolution',true),
  ('offshore.read','offshore','read','View offshore assignments and check-ins',false),
  ('offshore.manage','offshore','manage','Manage offshore assignments and check-ins',true),
  ('compliance.read','compliance','read','View compliance records and reports',false),
  ('compliance.manage','compliance','manage','Manage compliance records and reporting',true)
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
  ('admin','workforce.read'),
  ('admin','workforce.manage'),
  ('admin','academy.read'),
  ('admin','academy.manage'),
  ('admin','billing.read'),
  ('admin','billing.manage'),
  ('admin','incidents.read'),
  ('admin','incidents.manage'),
  ('admin','offshore.read'),
  ('admin','offshore.manage'),
  ('admin','compliance.read'),
  ('admin','compliance.manage'),
  ('support','workforce.read'),
  ('support','incidents.read'),
  ('auditor','workforce.read'),
  ('auditor','academy.read'),
  ('auditor','billing.read'),
  ('auditor','incidents.read'),
  ('auditor','offshore.read'),
  ('auditor','compliance.read'),
  ('auditor','platform.operations.read')
on conflict do nothing;

delete from public.platform_role_permissions
where role = 'admin' and permission_key = 'platform.operations.manage';

create table if not exists public.platform_operation_controls (
  operation_key text primary key,
  display_name text not null,
  description text not null,
  operational_state text not null default 'disabled',
  is_critical boolean not null default false,
  maintenance_message text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_operation_controls_state_check
    check (operational_state in ('enabled','read_only','maintenance','disabled'))
);

create index if not exists platform_operation_controls_state_idx
  on public.platform_operation_controls(operational_state);

create trigger platform_operation_controls_set_updated_at
before update on public.platform_operation_controls
for each row execute function public.set_updated_at();

insert into public.platform_operation_controls
  (operation_key, display_name, description, operational_state, is_critical)
values
  ('identity_access','Identity and access','Authentication and authorization control plane','enabled',true),
  ('administrator_management','Administrator management','Administrative account and permission management','enabled',true),
  ('audit_logging','Audit logging','Append-only administrative audit records','enabled',true),
  ('company_configuration','Company configuration','Institutional platform configuration','enabled',true),
  ('platform_operations','Platform operations','Operational control plane','enabled',true),
  ('workforce','Workforce','Workforce records and attendance operations','disabled',false),
  ('academy','Academy','Learning and development operations','disabled',false),
  ('billing','Billing','Billing and financial operations','disabled',false),
  ('incidents','Incidents','Incident and resolution operations','disabled',false),
  ('offshore','Offshore','Offshore assignment operations','disabled',false),
  ('compliance','Compliance','Compliance and reporting operations','disabled',false)
on conflict (operation_key) do nothing;

alter table public.platform_operation_controls enable row level security;

create policy platform_operation_controls_read_with_permission
on public.platform_operation_controls
for select
to authenticated
using (private.has_platform_permission('platform.operations.read'));

grant select on public.platform_operation_controls to authenticated;
revoke all on public.platform_operation_controls from anon;

create or replace function public.platform_operation_set(
  p_operation_key text,
  p_operational_state text,
  p_maintenance_message text,
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_state text;
  critical_operation boolean;
begin
  if p_operational_state not in ('enabled','read_only','maintenance','disabled') then
    raise exception 'Invalid operational state';
  end if;

  if p_operational_state = 'maintenance'
     and nullif(trim(coalesce(p_maintenance_message, '')), '') is null then
    raise exception 'A maintenance message is required for maintenance mode';
  end if;

  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.operations.manage'
  ) then
    raise exception 'Actor is not allowed to manage platform operations'
      using errcode = '42501';
  end if;

  select operational_state, is_critical
    into previous_state, critical_operation
  from public.platform_operation_controls
  where operation_key = p_operation_key
  for update;

  if not found then
    raise exception 'Platform operation not found'
      using errcode = 'P0002';
  end if;

  if critical_operation and p_operational_state <> 'enabled' then
    raise exception 'Critical platform operations cannot be paused or disabled';
  end if;

  update public.platform_operation_controls
  set operational_state = p_operational_state,
      maintenance_message = case
        when p_operational_state = 'maintenance' then trim(p_maintenance_message)
        else null
      end,
      updated_by = p_actor_user_id,
      updated_at = now()
  where operation_key = p_operation_key;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.operation.state_changed',
    'platform_operation', p_operation_key, 'success',
    jsonb_build_object(
      'previous_state', previous_state,
      'new_state', p_operational_state,
      'maintenance_message', p_maintenance_message
    ),
    p_correlation_id
  );
end;
$$;

revoke all on function public.platform_operation_set(text, text, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.platform_operation_set(text, text, text, uuid, uuid)
  to service_role;
