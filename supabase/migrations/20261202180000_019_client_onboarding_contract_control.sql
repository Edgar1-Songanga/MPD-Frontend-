-- Controlled client onboarding, contract activation and operator assignment.
-- Staged for review; all writes go through audited service-role RPCs.

alter table public.client_organizations
  add column created_by uuid references auth.users(id) on delete set null,
  add column updated_by uuid references auth.users(id) on delete set null;

alter table public.service_contracts
  add column signature_reference text
    check (signature_reference is null or length(btrim(signature_reference)) between 1 and 500),
  add column updated_by uuid references auth.users(id) on delete set null;

create or replace function private.is_active_client_manager(p_actor_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp
      on rp.role = pa.role
     and rp.permission_key = 'clients.manage'
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
  )
$function$;
revoke all on function private.is_active_client_manager(uuid) from public, anon, authenticated;

create or replace function public.platform_client_create(
  p_legal_name text,
  p_display_name text,
  p_slug text,
  p_country_code text,
  p_timezone text,
  p_contract_number text,
  p_starts_at date,
  p_ends_at date,
  p_service_keys text[],
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_client public.client_organizations%rowtype;
  v_contract public.service_contracts%rowtype;
  v_service_key text;
  v_count integer;
begin
  if not private.is_active_client_manager(p_actor_user_id) then
    raise exception 'Client management permission required' using errcode = '42501';
  end if;

  if p_legal_name is null or length(btrim(p_legal_name)) not between 2 and 200
    or p_display_name is null or length(btrim(p_display_name)) not between 2 and 120
    or p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or p_country_code is null or p_country_code !~ '^[A-Z]{2}$'
    or p_timezone is null or length(btrim(p_timezone)) not between 1 and 100
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = btrim(p_timezone))
    or p_contract_number is null or length(btrim(p_contract_number)) not between 2 and 100
    or (p_ends_at is not null and p_starts_at is not null and p_ends_at < p_starts_at)
  then
    raise exception 'Client or contract fields are invalid' using errcode = '22023';
  end if;

  if p_service_keys is null or cardinality(p_service_keys) < 1 or cardinality(p_service_keys) > 7 then
    raise exception 'Select between one and seven contracted services' using errcode = '22023';
  end if;

  if cardinality(p_service_keys) <> (
    select count(distinct requested.service_key) from unnest(p_service_keys) as requested(service_key)
  ) then
    raise exception 'Duplicate service keys are not allowed' using errcode = '22023';
  end if;

  select count(*) into v_count
  from unnest(p_service_keys) requested(service_key)
  join public.service_catalog catalog using (service_key);

  if v_count <> cardinality(p_service_keys) then
    raise exception 'One or more service keys are not registered' using errcode = '22023';
  end if;

  insert into public.client_organizations (
    legal_name, display_name, slug, country_code, timezone,
    status, created_by, updated_by
  )
  values (
    btrim(p_legal_name), btrim(p_display_name), lower(btrim(p_slug)),
    upper(btrim(p_country_code)), btrim(p_timezone),
    'onboarding', p_actor_user_id, p_actor_user_id
  )
  returning * into v_client;

  insert into public.service_contracts (
    client_id, contract_number, status, starts_at, ends_at,
    created_by, updated_by
  )
  values (
    v_client.id, btrim(p_contract_number), 'pending_signature',
    p_starts_at, p_ends_at, p_actor_user_id, p_actor_user_id
  )
  returning * into v_contract;

  foreach v_service_key in array p_service_keys loop
    insert into public.contract_services(contract_id, service_key, status)
    values (v_contract.id, v_service_key, 'active');
  end loop;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values
    (
      v_client.id, p_actor_user_id, 'client.created', 'client',
      v_client.id::text,
      jsonb_build_object('status', v_client.status),
      coalesce(p_correlation_id, gen_random_uuid())
    ),
    (
      v_client.id, p_actor_user_id, 'contract.created', 'service_contract',
      v_contract.id::text,
      jsonb_build_object('status', v_contract.status, 'service_count', cardinality(p_service_keys)),
      coalesce(p_correlation_id, gen_random_uuid())
    );

  return jsonb_build_object(
    'client', jsonb_build_object(
      'id', v_client.id, 'legal_name', v_client.legal_name,
      'display_name', v_client.display_name, 'slug', v_client.slug,
      'status', v_client.status
    ),
    'contract', jsonb_build_object(
      'id', v_contract.id, 'contract_number', v_contract.contract_number,
      'status', v_contract.status
    ),
    'service_keys', to_jsonb(p_service_keys),
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.platform_client_create(
  text,text,text,text,text,text,date,date,text[],uuid,uuid
) from public, anon, authenticated;
grant execute on function public.platform_client_create(
  text,text,text,text,text,text,date,date,text[],uuid,uuid
) to service_role;

create or replace function public.platform_client_activate_contract(
  p_contract_id uuid,
  p_actor_user_id uuid,
  p_signed_at timestamptz,
  p_signature_reference text,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contract public.service_contracts%rowtype;
  v_client public.client_organizations%rowtype;
begin
  if not private.is_active_client_manager(p_actor_user_id) then
    raise exception 'Client management permission required' using errcode = '42501';
  end if;

  if p_signed_at is null or p_signature_reference is null
    or length(btrim(p_signature_reference)) not between 1 and 500
  then
    raise exception 'Verified signature date and evidence reference are required' using errcode = '22023';
  end if;

  select * into v_contract
  from public.service_contracts
  where id = p_contract_id
  for update;

  if not found then
    raise exception 'Contract not found' using errcode = 'P0002';
  end if;

  if v_contract.status <> 'pending_signature' then
    raise exception 'Only contracts pending signature can be activated' using errcode = '55000';
  end if;

  if v_contract.ends_at is not null and v_contract.ends_at < current_date then
    raise exception 'An expired contract cannot be activated' using errcode = '55000';
  end if;

  if not exists (
    select 1 from public.contract_services
    where contract_id = p_contract_id and status = 'active'
  ) then
    raise exception 'A contract must include at least one active service' using errcode = '55000';
  end if;

  select * into v_client
  from public.client_organizations
  where id = v_contract.client_id
  for update;

  if v_client.status not in ('onboarding','active') then
    raise exception 'Client is not eligible for contract activation' using errcode = '55000';
  end if;

  update public.service_contracts
  set status = 'active',
      signed_at = p_signed_at,
      signature_reference = btrim(p_signature_reference),
      updated_by = p_actor_user_id,
      updated_at = now()
  where id = p_contract_id
  returning * into v_contract;

  update public.client_organizations
  set status = 'active',
      updated_by = p_actor_user_id,
      updated_at = now()
  where id = v_client.id
  returning * into v_client;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    v_client.id, p_actor_user_id, 'contract.activated', 'service_contract',
    v_contract.id::text,
    jsonb_build_object('signature_reference_recorded', true),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'client_id', v_client.id,
    'client_status', v_client.status,
    'contract_id', v_contract.id,
    'contract_status', v_contract.status,
    'signed_at', v_contract.signed_at,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.platform_client_activate_contract(uuid,uuid,timestamptz,text,uuid)
  from public, anon, authenticated;
grant execute on function public.platform_client_activate_contract(uuid,uuid,timestamptz,text,uuid)
  to service_role;

create or replace function public.platform_client_assign_operator(
  p_client_id uuid,
  p_operator_user_id uuid,
  p_access_level text,
  p_status text,
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_assignment public.client_operator_assignments%rowtype;
begin
  if not private.is_active_client_manager(p_actor_user_id) then
    raise exception 'Client management permission required' using errcode = '42501';
  end if;

  if p_access_level not in ('read','operate','approve')
    or p_status not in ('active','suspended')
  then
    raise exception 'Operator access configuration is invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.platform_admins
    where user_id = p_operator_user_id and status = 'active'
  ) then
    raise exception 'Target user is not an active platform operator' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.client_organizations
    where id = p_client_id and status in ('onboarding','active')
  ) then
    raise exception 'Client is not available for operator assignment' using errcode = 'P0002';
  end if;

  insert into public.client_operator_assignments (
    client_id, operator_user_id, access_level, status, assigned_by
  )
  values (
    p_client_id, p_operator_user_id, p_access_level, p_status, p_actor_user_id
  )
  on conflict (client_id, operator_user_id)
  do update set
    access_level = excluded.access_level,
    status = excluded.status,
    assigned_by = excluded.assigned_by,
    updated_at = now()
  returning * into v_assignment;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    p_client_id, p_actor_user_id, 'client.operator_assigned', 'operator_assignment',
    v_assignment.id::text,
    jsonb_build_object('access_level', p_access_level, 'status', p_status),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'id', v_assignment.id,
    'client_id', v_assignment.client_id,
    'operator_user_id', v_assignment.operator_user_id,
    'access_level', v_assignment.access_level,
    'status', v_assignment.status,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.platform_client_assign_operator(uuid,uuid,text,text,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.platform_client_assign_operator(uuid,uuid,text,text,uuid,uuid)
  to service_role;

create or replace function public.platform_client_set_membership(
  p_client_id uuid,
  p_member_user_id uuid,
  p_role text,
  p_status text,
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership public.client_memberships%rowtype;
begin
  if not private.is_active_client_manager(p_actor_user_id) then
    raise exception 'Client management permission required' using errcode = '42501';
  end if;

  if p_role not in ('owner','admin','approver','viewer')
    or p_status not in ('invited','active','suspended')
  then
    raise exception 'Client membership configuration is invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.client_organizations
    where id = p_client_id and status in ('onboarding','active')
  ) then
    raise exception 'Client is not available for membership assignment' using errcode = 'P0002';
  end if;

  insert into public.client_memberships(client_id,user_id,role,status)
  values (p_client_id,p_member_user_id,p_role,p_status)
  on conflict (client_id,user_id)
  do update set role = excluded.role, status = excluded.status, updated_at = now()
  returning * into v_membership;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    p_client_id, p_actor_user_id, 'client.membership_updated', 'client_membership',
    v_membership.id::text,
    jsonb_build_object('role', p_role, 'status', p_status),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'id', v_membership.id,
    'client_id', v_membership.client_id,
    'user_id', v_membership.user_id,
    'role', v_membership.role,
    'status', v_membership.status,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.platform_client_set_membership(uuid,uuid,text,text,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.platform_client_set_membership(uuid,uuid,text,text,uuid,uuid)
  to service_role;
