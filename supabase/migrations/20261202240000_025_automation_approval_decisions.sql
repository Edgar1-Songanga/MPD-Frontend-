-- Human approval decision for durable automation executions.
-- Only assigned approvers or active client managers can decide; the requester
-- cannot approve their own execution.

insert into public.platform_permissions
  (permission_key, resource, action, description, is_sensitive)
values
  ('automation.approve','automation','approve','Approve or reject pending automation executions within authorised client workspaces.',true)
on conflict (permission_key) do update
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
values
  ('owner','automation.approve'),
  ('admin','automation.approve'),
  ('support','automation.approve'),
  ('admin','automation.read'),
  ('support','automation.read')
on conflict do nothing;

create or replace function public.decide_automation_approval(
  p_approval_id uuid,
  p_decision text,
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_approval public.automation_approvals%rowtype;
  v_execution public.automation_executions%rowtype;
  v_access_level text;
  v_is_manager boolean := false;
begin
  if p_actor_user_id is null or p_decision not in ('approved','rejected') then
    raise exception 'Approval decision input is invalid' using errcode = '22023';
  end if;

  select * into v_approval
  from public.automation_approvals
  where id = p_approval_id
  for update;

  if not found then
    raise exception 'Automation approval not found' using errcode = 'P0002';
  end if;

  if v_approval.decision <> 'pending' then
    raise exception 'Automation approval has already been decided' using errcode = '55000';
  end if;

  select * into v_execution
  from public.automation_executions
  where id = v_approval.execution_id
    and client_id = v_approval.client_id
  for update;

  if not found or v_execution.status <> 'waiting_approval' or v_execution.approval_required is not true then
    raise exception 'Automation execution is not awaiting approval' using errcode = '55000';
  end if;

  if v_execution.requested_by = p_actor_user_id then
    raise exception 'The requester cannot approve their own execution' using errcode = '42501';
  end if;

  select private.is_active_client_manager(p_actor_user_id)
  into v_is_manager;

  select coa.access_level into v_access_level
  from public.client_operator_assignments coa
  join public.platform_admins pa
    on pa.user_id = coa.operator_user_id
   and pa.status = 'active'
  where coa.client_id = v_approval.client_id
    and coa.operator_user_id = p_actor_user_id
    and coa.status = 'active';

  if not coalesce(v_is_manager,false) and coalesce(v_access_level,'') <> 'approve' then
    raise exception 'An active approval assignment is required for this client' using errcode = '42501';
  end if;

  if v_approval.requested_approver is not null
    and v_approval.requested_approver <> p_actor_user_id
    and not coalesce(v_is_manager,false) then
    raise exception 'This approval is assigned to another approver' using errcode = '42501';
  end if;

  update public.automation_approvals
  set decision = p_decision,
      decided_by = p_actor_user_id,
      decided_at = now()
  where id = p_approval_id
  returning * into v_approval;

  update public.automation_executions
  set status = case when p_decision = 'approved' then 'queued' else 'cancelled' end,
      approval_required = false,
      failure_code = case when p_decision = 'rejected' then 'APPROVAL_REJECTED' else null end,
      next_attempt_at = case when p_decision = 'approved' then now() else null end,
      locked_at = null,
      completed_at = case when p_decision = 'rejected' then now() else null end,
      updated_at = now()
  where id = v_execution.id
  returning * into v_execution;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    v_approval.client_id,
    p_actor_user_id,
    'automation.approval.' || p_decision,
    'automation_approval',
    v_approval.id::text,
    jsonb_build_object(
      'execution_id', v_execution.id,
      'automation_id', v_execution.automation_id,
      'decision', p_decision
    ),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'approval', jsonb_build_object(
      'id', v_approval.id,
      'client_id', v_approval.client_id,
      'decision', v_approval.decision,
      'decided_by', v_approval.decided_by,
      'decided_at', v_approval.decided_at
    ),
    'execution', jsonb_build_object(
      'id', v_execution.id,
      'status', v_execution.status,
      'automation_id', v_execution.automation_id,
      'failure_code', v_execution.failure_code
    )
  );
end;
$function$;

revoke all on function public.decide_automation_approval(uuid,text,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.decide_automation_approval(uuid,text,uuid,uuid)
  to service_role;
