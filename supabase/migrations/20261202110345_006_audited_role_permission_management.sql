create or replace function public.platform_role_permissions_replace(
  p_role text,
  p_permission_keys text[],
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_count integer;
  valid_count integer;
begin
  if p_role not in ('admin', 'support', 'auditor') then
    raise exception 'Only non-owner platform roles can be configured';
  end if;

  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.permissions.manage'
  ) then
    raise exception 'Actor is not allowed to manage platform permissions'
      using errcode = '42501';
  end if;

  if p_permission_keys is null
     or not ('platform.dashboard.read' = any(p_permission_keys)) then
    raise exception 'The dashboard read permission is mandatory for platform roles';
  end if;

  select count(distinct key) into requested_count
  from unnest(p_permission_keys) as key;

  select count(*) into valid_count
  from public.platform_permissions
  where permission_key = any(p_permission_keys);

  if requested_count <> cardinality(p_permission_keys)
     or valid_count <> requested_count then
    raise exception 'Permission list contains duplicates or unknown permissions';
  end if;

  delete from public.platform_role_permissions where role = p_role;

  insert into public.platform_role_permissions(role, permission_key)
  select p_role, key
  from unnest(p_permission_keys) as key;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.role_permissions.updated',
    'platform_role', p_role, 'success',
    jsonb_build_object('permission_keys', to_jsonb(p_permission_keys)),
    p_correlation_id
  );
end;
$$;

revoke all on function public.platform_role_permissions_replace(text, text[], uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.platform_role_permissions_replace(text, text[], uuid, uuid)
  to service_role;
