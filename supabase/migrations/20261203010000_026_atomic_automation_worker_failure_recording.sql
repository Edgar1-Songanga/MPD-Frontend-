-- Atomically persist worker failures and enforce the execution retry ceiling.
-- This is deliberately service-role only; callers cannot choose the next attempt.

create or replace function public.record_automation_worker_failure(
  p_execution_id uuid,
  p_client_id uuid,
  p_failure_code text default 'WORKER_INTERNAL_ERROR'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_execution public.automation_executions%rowtype;
  v_next_attempt integer;
  v_max_attempts integer;
  v_initial_delay_ms bigint;
  v_max_delay_ms bigint;
  v_delay_ms bigint;
  v_exhausted boolean;
  v_retryable boolean;
  v_now timestamptz := now();
begin
  if p_execution_id is null or p_client_id is null then
    raise exception 'Execution and client identifiers are required' using errcode = '22023';
  end if;

  if p_failure_code is null or p_failure_code !~ '^[A-Z][A-Z0-9_]{2,79}$' then
    raise exception 'Failure code is invalid' using errcode = '22023';
  end if;

  select *
  into v_execution
  from public.automation_executions
  where id = p_execution_id
    and client_id = p_client_id
  for update;

  if not found then
    raise exception 'Automation execution not found' using errcode = 'P0002';
  end if;

  -- The claim function sets a lease before the engine transitions the row to
  -- running. Accept a leased queued/retry row so failures before engine startup
  -- are also bounded. A completed callback has already cleared locked_at.
  if v_execution.status not in ('queued','retry_scheduled','running')
    or v_execution.locked_at is null then
    return jsonb_build_object(
      'updated', false,
      'status', v_execution.status,
      'attempt', v_execution.attempt,
      'max_attempts', v_execution.max_attempts
    );
  end if;

  v_next_attempt := v_execution.attempt + 1;
  v_max_attempts := v_execution.max_attempts;
  -- Invalid or disallowed definitions are permanent failures; infrastructure
  -- and worker-boundary failures remain retryable up to the configured ceiling.
  v_retryable := p_failure_code not in (
    'AUTOMATION_NOT_ALLOWLISTED',
    'AUTOMATION_DEFINITION_INVALID'
  );
  v_exhausted := (not v_retryable) or v_next_attempt >= v_max_attempts;

  v_initial_delay_ms := case
    when coalesce(v_execution.retry_policy ->> 'initialDelayMs', '') ~ '^[0-9]{1,10}$'
      then greatest(1000, least(60000, (v_execution.retry_policy ->> 'initialDelayMs')::bigint))
    else 30000
  end;

  v_max_delay_ms := case
    when coalesce(v_execution.retry_policy ->> 'maxDelayMs', '') ~ '^[0-9]{1,10}$'
      then greatest(v_initial_delay_ms, least(3600000, (v_execution.retry_policy ->> 'maxDelayMs')::bigint))
    else 3600000
  end;

  v_delay_ms := least(
    v_max_delay_ms,
    v_initial_delay_ms * power(2::numeric, least(greatest(v_next_attempt - 1, 0), 10))::bigint
  );

  insert into public.automation_execution_attempts (
    execution_id, attempt_number, status, started_at, finished_at, failure_code,
    metadata
  )
  values (
    v_execution.id, v_next_attempt, 'failed', v_now, v_now, p_failure_code,
    jsonb_build_object('source', 'worker_boundary')
  )
  on conflict (execution_id, attempt_number) do nothing;

  update public.automation_executions
  set status = case when v_exhausted then 'failed' else 'retry_scheduled' end,
      attempt = v_next_attempt,
      next_attempt_at = case
        when v_exhausted then null
        else v_now + (v_delay_ms::double precision * interval '1 millisecond')
      end,
      failure_code = p_failure_code,
      locked_at = null,
      completed_at = case when v_exhausted then v_now else null end,
      updated_at = v_now
  where id = v_execution.id
    and client_id = v_execution.client_id
  returning * into v_execution;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    v_execution.client_id,
    null,
    'automation.worker_failure',
    'automation_execution',
    v_execution.id::text,
    jsonb_build_object(
      'failure_code', p_failure_code,
      'attempt', v_execution.attempt,
      'max_attempts', v_execution.max_attempts,
      'status', v_execution.status
    ),
    v_execution.correlation_id
  );

  return jsonb_build_object(
    'updated', true,
    'execution_id', v_execution.id,
    'status', v_execution.status,
    'attempt', v_execution.attempt,
    'max_attempts', v_execution.max_attempts,
    'next_attempt_at', v_execution.next_attempt_at,
    'completed_at', v_execution.completed_at
  );
end;
$function$;

revoke all on function public.record_automation_worker_failure(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.record_automation_worker_failure(uuid,uuid,text)
  to service_role;
