alter table public.platform_operation_controls
  add column if not exists implementation_state text not null default 'in_development';

alter table public.platform_operation_controls
  add constraint platform_operation_controls_implementation_state_check
  check (implementation_state in ('available','in_development','planned'));

update public.platform_operation_controls
set implementation_state = case
  when is_critical then 'available'
  else 'in_development'
end;

drop policy if exists platform_operation_controls_read_with_permission
on public.platform_operation_controls;

create policy platform_operation_controls_read_with_permission
on public.platform_operation_controls
for select
to authenticated
using (
  private.has_platform_permission('platform.operations.read')
  or private.has_platform_permission(operation_key || '.read')
  or private.has_platform_permission(operation_key || '.manage')
);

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
  implementation_status text;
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

  select operational_state, is_critical, implementation_state
    into previous_state, critical_operation, implementation_status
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

  if implementation_status <> 'available' and p_operational_state <> 'disabled' then
    raise exception 'An operation cannot be enabled until its implementation is validated';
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
      'implementation_state', implementation_status,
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
