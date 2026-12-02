revoke all on public.platform_admins from service_role;
grant select on public.platform_admins to service_role;

revoke all on public.platform_audit_logs from service_role;
revoke all on public.platform_company from service_role;
revoke all on public.platform_permissions from service_role;
revoke all on public.platform_role_permissions from service_role;
revoke all on public.platform_products from service_role;
revoke all on public.platform_operation_controls from service_role;

alter default privileges in schema public
  revoke all on tables from service_role;
alter default privileges in schema public
  revoke all on sequences from service_role;
alter default privileges in schema public
  revoke execute on functions from service_role;

create or replace function public.platform_audit_append(
  p_actor_user_id uuid,
  p_action text,
  p_resource_type text,
  p_resource_id text,
  p_outcome text,
  p_metadata jsonb,
  p_correlation_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  audit_id uuid;
begin
  if nullif(trim(coalesce(p_action, '')), '') is null
     or length(p_action) > 120 then
    raise exception 'A valid audit action is required';
  end if;

  if nullif(trim(coalesce(p_resource_type, '')), '') is null
     or length(p_resource_type) > 80 then
    raise exception 'A valid audit resource type is required';
  end if;

  if p_outcome not in ('success','failure','blocked') then
    raise exception 'Invalid audit outcome';
  end if;

  if p_actor_user_id is not null
     and not exists (select 1 from auth.users where id = p_actor_user_id) then
    raise exception 'Audit actor does not exist';
  end if;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id,
    trim(p_action),
    trim(p_resource_type),
    p_resource_id,
    p_outcome,
    coalesce(p_metadata, '{}'::jsonb),
    p_correlation_id
  )
  returning id into audit_id;

  return audit_id;
end;
$$;

revoke all on function public.platform_audit_append(uuid, text, text, text, text, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.platform_audit_append(uuid, text, text, text, text, jsonb, uuid)
  to service_role;
