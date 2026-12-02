-- Serialize owner-account mutations and prevent accidental loss of the final active owner.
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
as $function$
declare
  actor_role text;
begin
  perform pg_catalog.pg_advisory_xact_lock(721004, 1);

  if p_role not in ('owner', 'admin', 'support', 'auditor') then
    raise exception 'Invalid platform administrator role';
  end if;

  select pa.role into actor_role
  from public.platform_admins pa
  join public.platform_role_permissions rp on rp.role = pa.role
  where pa.user_id = p_actor_user_id
    and pa.status = 'active'
    and rp.permission_key = 'platform.admins.create';

  if not found then
    raise exception 'Actor is not allowed to create platform administrators'
      using errcode = '42501';
  end if;

  if p_role = 'owner' and actor_role <> 'owner' then
    raise exception 'Only an active owner can create another owner'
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
$function$;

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
as $function$
declare
  actor_role text;
  previous_role text;
  previous_status text;
  active_owner_count bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(721004, 1);

  if p_role not in ('owner', 'admin', 'support', 'auditor') then
    raise exception 'Invalid platform administrator role';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Invalid platform administrator status';
  end if;

  select pa.role into actor_role
  from public.platform_admins pa
  join public.platform_role_permissions rp on rp.role = pa.role
  where pa.user_id = p_actor_user_id
    and pa.status = 'active'
    and rp.permission_key = 'platform.admins.update';

  if not found then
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

  if (previous_role = 'owner' or p_role = 'owner') and actor_role <> 'owner' then
    raise exception 'Only an active owner can change an owner account or assign the owner role'
      using errcode = '42501';
  end if;

  if previous_role = 'owner'
     and previous_status = 'active'
     and (p_role <> 'owner' or p_status <> 'active') then
    select count(*) into active_owner_count
    from public.platform_admins
    where role = 'owner' and status = 'active';

    if active_owner_count <= 1 then
      raise exception 'The final active owner cannot be demoted or suspended';
    end if;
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
$function$;

create or replace function public.platform_admin_delete(
  p_user_id uuid,
  p_actor_user_id uuid,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_role text;
  previous_role text;
  previous_status text;
  active_owner_count bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(721004, 1);

  select pa.role into actor_role
  from public.platform_admins pa
  join public.platform_role_permissions rp on rp.role = pa.role
  where pa.user_id = p_actor_user_id
    and pa.status = 'active'
    and rp.permission_key = 'platform.admins.delete';

  if not found then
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

  if previous_role = 'owner' and actor_role <> 'owner' then
    raise exception 'Only an active owner can remove an owner account'
      using errcode = '42501';
  end if;

  if previous_role = 'owner' and previous_status = 'active' then
    select count(*) into active_owner_count
    from public.platform_admins
    where role = 'owner' and status = 'active';

    if active_owner_count <= 1 then
      raise exception 'The final active owner cannot be removed';
    end if;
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
$function$;
