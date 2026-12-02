-- Audited operator workflow for client service request lifecycle.
-- Staged for review; do not apply until the complete migration set is validated.

alter table public.client_service_requests
  add column updated_by uuid references auth.users(id) on delete set null,
  add column operator_note text not null default ''
    check (length(operator_note) <= 2000);

create or replace function private.audit_client_service_request_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status is distinct from new.status then
    insert into public.client_audit_logs (
      client_id, actor_user_id, action, resource_type, resource_id,
      metadata, correlation_id
    )
    values (
      new.client_id,
      new.updated_by,
      'client_request.status_changed',
      'service_request',
      new.id::text,
      jsonb_build_object(
        'previous_status', old.status,
        'next_status', new.status
      ),
      new.correlation_id
    );
  end if;
  return new;
end;
$function$;
revoke all on function private.audit_client_service_request_status_change()
  from public, anon, authenticated;

create trigger client_service_request_status_audit_after_update
after update of status on public.client_service_requests
for each row execute function private.audit_client_service_request_status_change();

create or replace function public.client_service_request_transition(
  p_request_id uuid,
  p_next_status text,
  p_actor_user_id uuid,
  p_operator_note text default '',
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.client_service_requests%rowtype;
  v_is_global_manager boolean;
  v_assignment_level text;
  v_can_approve boolean;
  v_allowed boolean := false;
begin
  if p_actor_user_id is null then
    raise exception 'Authenticated operator is required' using errcode = '42501';
  end if;

  if p_next_status not in (
    'triaged','in_progress','waiting_client','awaiting_approval',
    'completed','rejected','cancelled'
  ) then
    raise exception 'Invalid service request status' using errcode = '22023';
  end if;

  if length(coalesce(p_operator_note, '')) > 2000 then
    raise exception 'Operator note is too long' using errcode = '22023';
  end if;

  select * into v_request
  from public.client_service_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Service request not found' using errcode = 'P0002';
  end if;

  select exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'clients.manage'
  ) into v_is_global_manager;

  select coa.access_level into v_assignment_level
  from public.client_operator_assignments coa
  join public.platform_admins pa
    on pa.user_id = coa.operator_user_id
   and pa.status = 'active'
  where coa.client_id = v_request.client_id
    and coa.operator_user_id = p_actor_user_id
    and coa.status = 'active';

  if not v_is_global_manager and v_assignment_level is null then
    raise exception 'No active assignment for this client' using errcode = '42501';
  end if;

  if not v_is_global_manager and v_assignment_level not in ('operate','approve') then
    raise exception 'An operational assignment is required' using errcode = '42501';
  end if;

  v_can_approve := v_is_global_manager or v_assignment_level = 'approve';

  if v_request.status = 'submitted' then
    v_allowed := p_next_status in ('triaged','rejected');
  elsif v_request.status = 'triaged' then
    v_allowed := p_next_status in ('in_progress','waiting_client','awaiting_approval','rejected');
  elsif v_request.status = 'in_progress' then
    v_allowed := p_next_status in ('waiting_client','awaiting_approval','completed','rejected');
  elsif v_request.status = 'waiting_client' then
    v_allowed := p_next_status in ('triaged','in_progress','cancelled');
  elsif v_request.status = 'awaiting_approval' then
    v_allowed := p_next_status in ('in_progress','rejected') and v_can_approve;
  end if;

  if not v_allowed then
    raise exception 'The requested status transition is not permitted' using errcode = '42501';
  end if;

  if v_request.status = 'awaiting_approval' and not v_can_approve then
    raise exception 'An approver is required for this decision' using errcode = '42501';
  end if;

  update public.client_service_requests
  set status = p_next_status,
      updated_by = p_actor_user_id,
      operator_note = coalesce(p_operator_note, ''),
      updated_at = now(),
      correlation_id = coalesce(p_correlation_id, gen_random_uuid())
  where id = p_request_id
  returning * into v_request;

  return jsonb_build_object(
    'id', v_request.id,
    'client_id', v_request.client_id,
    'status', v_request.status,
    'updated_at', v_request.updated_at,
    'correlation_id', v_request.correlation_id
  );
end;
$function$;

revoke all on function public.client_service_request_transition(uuid,text,uuid,text,uuid)
  from public, anon, authenticated;
grant execute on function public.client_service_request_transition(uuid,text,uuid,text,uuid)
  to service_role;
