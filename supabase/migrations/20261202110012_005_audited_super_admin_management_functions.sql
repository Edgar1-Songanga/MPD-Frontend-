create or replace function public.platform_admin_create(
  p_user_id uuid,
  p_role text,
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role not in ('owner', 'admin', 'support', 'auditor') then
    raise exception 'Invalid platform administrator role';
  end if;

  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.admins.create'
  ) then
    raise exception 'Actor is not allowed to create platform administrators'
      using errcode = '42501';
  end if;

  insert into public.platform_admins(user_id, role, status, created_by)
  values (p_user_id, p_role, 'active', p_actor_user_id);

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.admin.created', 'platform_admin',
    p_user_id::text, 'success',
    jsonb_build_object('role', p_role, 'status', 'active'),
    p_correlation_id
  );
end;
$$;

create or replace function public.platform_admin_update(
  p_user_id uuid,
  p_role text,
  p_status text,
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_role text;
  previous_status text;
begin
  if p_role not in ('owner', 'admin', 'support', 'auditor') then
    raise exception 'Invalid platform administrator role';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Invalid platform administrator status';
  end if;

  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.admins.update'
  ) then
    raise exception 'Actor is not allowed to update platform administrators'
      using errcode = '42501';
  end if;

  select role, status into previous_role, previous_status
  from public.platform_admins
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'Platform administrator not found'
      using errcode = 'P0002';
  end if;

  update public.platform_admins
  set role = p_role, status = p_status, updated_at = now()
  where user_id = p_user_id;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.admin.updated', 'platform_admin',
    p_user_id::text, 'success',
    jsonb_build_object(
      'previous_role', previous_role,
      'new_role', p_role,
      'previous_status', previous_status,
      'new_status', p_status
    ),
    p_correlation_id
  );
end;
$$;

create or replace function public.platform_admin_delete(
  p_user_id uuid,
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_role text;
  previous_status text;
begin
  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.admins.delete'
  ) then
    raise exception 'Actor is not allowed to delete platform administrators'
      using errcode = '42501';
  end if;

  select role, status into previous_role, previous_status
  from public.platform_admins
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'Platform administrator not found'
      using errcode = 'P0002';
  end if;

  delete from public.platform_admins where user_id = p_user_id;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.admin.deleted', 'platform_admin',
    p_user_id::text, 'success',
    jsonb_build_object('previous_role', previous_role, 'previous_status', previous_status),
    p_correlation_id
  );
end;
$$;

revoke all on function public.platform_admin_create(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.platform_admin_update(uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.platform_admin_delete(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_admin_create(uuid, text, uuid, uuid) to service_role;
grant execute on function public.platform_admin_update(uuid, text, text, uuid, uuid) to service_role;
grant execute on function public.platform_admin_delete(uuid, uuid, uuid) to service_role;
