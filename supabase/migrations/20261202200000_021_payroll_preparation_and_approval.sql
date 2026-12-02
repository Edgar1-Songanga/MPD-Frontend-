-- Payroll preparation and dual-control approval. Payment execution is intentionally
-- outside this migration until jurisdiction-specific rules and payment rails are verified.

alter table public.client_payroll_periods
  add column approved_by uuid references auth.users(id) on delete set null,
  add column approved_at timestamptz;

alter table public.client_payroll_periods
  add constraint client_payroll_periods_approval_state_check
  check (
    (status in ('approved','processing','processed','closed')
      and approved_by is not null and approved_at is not null)
    or
    (status in ('draft','review','cancelled')
      and approved_by is null and approved_at is null)
  );

create or replace function private.guard_client_payroll_period_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if v_actor is not null then
      new.created_by := v_actor;
      new.updated_by := v_actor;
    end if;
    if new.status <> 'draft' or new.approved_by is not null or new.approved_at is not null then
      raise exception 'Payroll periods must be created as unapproved drafts' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.client_id is distinct from old.client_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Payroll period identity and creator are immutable' using errcode = '42501';
  end if;

  if v_actor is not null then
    new.updated_by := v_actor;
  end if;

  if (
    new.status is distinct from old.status
    or new.approved_by is distinct from old.approved_by
    or new.approved_at is distinct from old.approved_at
  ) and current_setting('role', true) is distinct from 'service_role' then
    raise exception 'Payroll status and approval fields can only be changed by the transition function'
      using errcode = '42501';
  end if;

  if old.status <> 'draft' and (
    new.period_code is distinct from old.period_code
    or new.starts_on is distinct from old.starts_on
    or new.ends_on is distinct from old.ends_on
    or new.currency_code is distinct from old.currency_code
  ) then
    raise exception 'A payroll period cannot be edited after leaving draft'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;
revoke all on function private.guard_client_payroll_period_mutation() from public, anon, authenticated;

-- Authenticated operators may create periods, but may not directly mutate
-- periods after creation. Status/approval transitions are service-role RPC only.
revoke update on public.client_payroll_periods from authenticated;

create trigger client_payroll_period_guard_before_change
before insert or update on public.client_payroll_periods
for each row execute function private.guard_client_payroll_period_mutation();

create or replace function private.guard_client_payroll_item_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period_status text;
  v_period_currency char(3);
  v_actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if v_actor is not null then
      new.created_by := v_actor;
      new.updated_by := v_actor;
    end if;
  else
    if new.id is distinct from old.id
      or new.client_id is distinct from old.client_id
      or new.created_by is distinct from old.created_by then
      raise exception 'Payroll item identity and creator are immutable' using errcode = '42501';
    end if;
    if v_actor is not null then
      new.updated_by := v_actor;
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    raise exception 'Payroll item status is controlled by the payroll workflow'
      using errcode = '42501';
  end if;

  select status, currency_code into v_period_status, v_period_currency
  from public.client_payroll_periods
  where id = new.payroll_period_id
    and client_id = new.client_id;

  if v_period_status is null or v_period_status <> 'draft' then
    raise exception 'Payroll items can only be changed while the parent period is draft'
      using errcode = '42501';
  end if;

  if new.currency_code <> v_period_currency then
    raise exception 'Payroll item currency must match the parent period currency'
      using errcode = '22023';
  end if;

  if new.status <> 'draft' then
    raise exception 'Payroll items must remain in draft until an approved workflow is implemented'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;
revoke all on function private.guard_client_payroll_item_mutation() from public, anon, authenticated;

create trigger client_payroll_item_guard_before_change
before insert or update on public.client_payroll_items
for each row execute function private.guard_client_payroll_item_mutation();

create or replace function public.client_payroll_period_transition(
  p_period_id uuid,
  p_next_status text,
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period public.client_payroll_periods%rowtype;
  v_is_global_manager boolean;
  v_assignment_level text;
  v_can_approve boolean;
  v_allowed boolean := false;
begin
  if p_actor_user_id is null then
    raise exception 'Authenticated operator is required' using errcode = '42501';
  end if;

  if p_next_status not in ('draft','review','approved','cancelled') then
    raise exception 'Payroll status is not available in the current release' using errcode = '22023';
  end if;

  select * into v_period
  from public.client_payroll_periods
  where id = p_period_id
  for update;

  if not found then
    raise exception 'Payroll period not found' using errcode = 'P0002';
  end if;

  select private.is_active_client_manager(p_actor_user_id)
  into v_is_global_manager;

  select coa.access_level into v_assignment_level
  from public.client_operator_assignments coa
  join public.platform_admins pa
    on pa.user_id = coa.operator_user_id
   and pa.status = 'active'
  where coa.client_id = v_period.client_id
    and coa.operator_user_id = p_actor_user_id
    and coa.status = 'active';

  if not v_is_global_manager and v_assignment_level is null then
    raise exception 'No active assignment for this client' using errcode = '42501';
  end if;

  if not v_is_global_manager and v_assignment_level not in ('operate','approve') then
    raise exception 'An operational assignment is required' using errcode = '42501';
  end if;

  v_can_approve := v_is_global_manager or v_assignment_level = 'approve';

  if v_period.status = 'draft' then
    v_allowed := p_next_status in ('review','cancelled');
  elsif v_period.status = 'review' then
    v_allowed := p_next_status in ('draft','cancelled')
      or (p_next_status = 'approved' and v_can_approve
        and v_period.created_by is distinct from p_actor_user_id);
  end if;

  if not v_allowed then
    raise exception 'Payroll status transition is not permitted' using errcode = '42501';
  end if;

  update public.client_payroll_periods
  set status = p_next_status,
      approved_by = case when p_next_status = 'approved' then p_actor_user_id else null end,
      approved_at = case when p_next_status = 'approved' then now() else null end,
      updated_by = p_actor_user_id,
      updated_at = now()
  where id = p_period_id
  returning * into v_period;

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id,
    metadata, correlation_id
  )
  values (
    v_period.client_id,
    p_actor_user_id,
    'payroll.period.status_changed',
    'payroll_period',
    v_period.id::text,
    jsonb_build_object('next_status', v_period.status),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'id', v_period.id,
    'client_id', v_period.client_id,
    'period_code', v_period.period_code,
    'status', v_period.status,
    'approved_by', v_period.approved_by,
    'approved_at', v_period.approved_at,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;

revoke all on function public.client_payroll_period_transition(uuid,text,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.client_payroll_period_transition(uuid,text,uuid,uuid)
  to service_role;
