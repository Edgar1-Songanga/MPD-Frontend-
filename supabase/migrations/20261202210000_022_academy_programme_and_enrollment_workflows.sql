-- Academy programme publication, enrolment capacity and completion controls.

alter table public.client_training_programs
  add column published_by uuid references auth.users(id) on delete set null,
  add column published_at timestamptz;

alter table public.client_training_enrollments
  add column completed_by uuid references auth.users(id) on delete set null;

alter table public.client_training_programs
  add constraint client_training_programs_publication_state_check
  check (
    (status = 'published' and published_by is not null and published_at is not null)
    or
    (status = 'draft' and published_by is null and published_at is null)
    or
    status in ('archived','cancelled')
  );

alter table public.client_training_enrollments
  add constraint client_training_enrollments_completion_state_check
  check (
    (status = 'completed' and progress_percent = 100 and completed_at is not null and completed_by is not null)
    or
    (status <> 'completed' and completed_at is null and completed_by is null)
  );

create or replace function private.guard_client_training_program_mutation()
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
    if new.status <> 'draft' or new.published_by is not null or new.published_at is not null then
      raise exception 'Training programmes must be created as drafts' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.client_id is distinct from old.client_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Training programme identity and creator are immutable' using errcode = '42501';
  end if;

  if v_actor is not null then new.updated_by := v_actor; end if;

  if (
    new.status is distinct from old.status
    or new.published_by is distinct from old.published_by
    or new.published_at is distinct from old.published_at
  ) and current_setting('app.academy_program_transition', true) is distinct from 'on' then
    raise exception 'Programme publication state can only be changed through its workflow'
      using errcode = '42501';
  end if;

  if old.status <> 'draft' and (
    new.program_code is distinct from old.program_code
    or new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.delivery_mode is distinct from old.delivery_mode
    or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.capacity is distinct from old.capacity
  ) then
    raise exception 'Published programmes cannot be edited'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;
revoke all on function private.guard_client_training_program_mutation() from public, anon, authenticated;

create trigger client_training_program_guard_before_change
before insert or update on public.client_training_programs
for each row execute function private.guard_client_training_program_mutation();

create or replace function private.guard_client_training_enrollment_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_program_status text;
  v_program_capacity integer;
  v_active_enrollments integer;
  v_employee_status text;
begin
  if tg_op = 'INSERT' then
    if v_actor is not null then
      new.created_by := v_actor;
      new.updated_by := v_actor;
    end if;

    new.invited_at := coalesce(new.invited_at, now());
    new.started_at := null;
    new.completed_at := null;
    new.completed_by := null;

    if new.status <> 'invited' or new.progress_percent <> 0 then
      raise exception 'New training enrolments must start as invited'
        using errcode = '42501';
    end if;

    select status, capacity into v_program_status, v_program_capacity
    from public.client_training_programs
    where id = new.program_id and client_id = new.client_id
    for update;

    if v_program_status is distinct from 'published' then
      raise exception 'Only published programmes accept enrolments'
        using errcode = '55000';
    end if;

    select employment_status into v_employee_status
    from public.client_employees
    where id = new.employee_id and client_id = new.client_id;

    if v_employee_status is distinct from 'active' then
      raise exception 'Only active client employees can be enrolled'
        using errcode = '23514';
    end if;

    if v_program_capacity is not null then
      select count(*) into v_active_enrollments
      from public.client_training_enrollments
      where client_id = new.client_id
        and program_id = new.program_id
        and status in ('invited','enrolled','in_progress','completed');

      if v_active_enrollments >= v_program_capacity then
        raise exception 'Training programme capacity has been reached'
          using errcode = '23514';
      end if;
    end if;

    return new;
  end if;

  if new.id is distinct from old.id
    or new.client_id is distinct from old.client_id
    or new.program_id is distinct from old.program_id
    or new.employee_id is distinct from old.employee_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Training enrolment identity and creator are immutable'
      using errcode = '42501';
  end if;

  if v_actor is not null then new.updated_by := v_actor; end if;

  if (
    new.status is distinct from old.status
    or new.progress_percent is distinct from old.progress_percent
    or new.invited_at is distinct from old.invited_at
    or new.started_at is distinct from old.started_at
    or new.completed_at is distinct from old.completed_at
    or new.completed_by is distinct from old.completed_by
  ) and current_setting('app.academy_enrollment_transition', true) is distinct from 'on' then
    raise exception 'Enrolment progress and status can only be changed through its workflow'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;
revoke all on function private.guard_client_training_enrollment_mutation() from public, anon, authenticated;

create trigger client_training_enrollment_guard_before_change
before insert or update on public.client_training_enrollments
for each row execute function private.guard_client_training_enrollment_mutation();

create or replace function public.client_training_program_transition(
  p_program_id uuid,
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
  v_program public.client_training_programs%rowtype;
  v_is_global_manager boolean;
  v_assignment_level text;
  v_can_approve boolean;
  v_allowed boolean := false;
begin
  if p_actor_user_id is null or p_next_status not in ('published','archived','cancelled') then
    raise exception 'Invalid programme transition' using errcode = '22023';
  end if;

  select * into v_program
  from public.client_training_programs
  where id = p_program_id
  for update;

  if not found then raise exception 'Training programme not found' using errcode = 'P0002'; end if;

  select private.is_active_client_manager(p_actor_user_id) into v_is_global_manager;
  select coa.access_level into v_assignment_level
  from public.client_operator_assignments coa
  join public.platform_admins pa on pa.user_id = coa.operator_user_id and pa.status = 'active'
  where coa.client_id = v_program.client_id
    and coa.operator_user_id = p_actor_user_id
    and coa.status = 'active';

  if not v_is_global_manager and v_assignment_level is null then
    raise exception 'No active assignment for this client' using errcode = '42501';
  end if;
  if not v_is_global_manager and v_assignment_level not in ('operate','approve') then
    raise exception 'An operational assignment is required' using errcode = '42501';
  end if;

  v_can_approve := v_is_global_manager or v_assignment_level = 'approve';

  if v_program.status = 'draft' then
    v_allowed := (p_next_status = 'published' and v_can_approve)
      or p_next_status = 'cancelled';
  elsif v_program.status = 'published' then
    v_allowed := p_next_status = 'archived' and v_can_approve;
  end if;

  if not v_allowed then
    raise exception 'Programme transition requires an authorised approver' using errcode = '42501';
  end if;

  if p_next_status = 'published' then
    if v_program.starts_at is not null and v_program.ends_at is not null
      and v_program.ends_at < v_program.starts_at then
      raise exception 'Programme dates are invalid' using errcode = '22023';
    end if;
    perform pg_catalog.set_config('app.academy_program_transition','on',true);
  else
    perform pg_catalog.set_config('app.academy_program_transition','on',true);
  end if;

  update public.client_training_programs
  set status = p_next_status,
      published_by = case when p_next_status = 'published' then p_actor_user_id else published_by end,
      published_at = case when p_next_status = 'published' then now() else published_at end,
      updated_by = p_actor_user_id,
      updated_at = now()
  where id = p_program_id
  returning * into v_program;

  perform pg_catalog.set_config('app.academy_program_transition','off',true);

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id, metadata, correlation_id
  )
  values (
    v_program.client_id, p_actor_user_id, 'academy.program.status_changed',
    'training_program', v_program.id::text,
    jsonb_build_object('next_status', v_program.status),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'id', v_program.id,
    'client_id', v_program.client_id,
    'status', v_program.status,
    'published_by', v_program.published_by,
    'published_at', v_program.published_at,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.client_training_program_transition(uuid,text,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.client_training_program_transition(uuid,text,uuid,uuid)
  to service_role;

create or replace function public.client_training_enrollment_transition(
  p_enrollment_id uuid,
  p_next_status text,
  p_progress_percent numeric,
  p_actor_user_id uuid,
  p_correlation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_enrollment public.client_training_enrollments%rowtype;
  v_is_global_manager boolean;
  v_assignment_level text;
  v_allowed boolean := false;
begin
  if p_actor_user_id is null
    or p_next_status not in ('enrolled','in_progress','completed','withdrawn')
    or p_progress_percent is null
    or p_progress_percent < 0 or p_progress_percent > 100
  then
    raise exception 'Invalid training enrolment transition' using errcode = '22023';
  end if;

  select * into v_enrollment
  from public.client_training_enrollments
  where id = p_enrollment_id
  for update;

  if not found then raise exception 'Training enrolment not found' using errcode = 'P0002'; end if;

  select private.is_active_client_manager(p_actor_user_id) into v_is_global_manager;
  select coa.access_level into v_assignment_level
  from public.client_operator_assignments coa
  join public.platform_admins pa on pa.user_id = coa.operator_user_id and pa.status = 'active'
  where coa.client_id = v_enrollment.client_id
    and coa.operator_user_id = p_actor_user_id
    and coa.status = 'active';

  if not v_is_global_manager and (
    v_assignment_level is null or v_assignment_level not in ('operate','approve')
  ) then
    raise exception 'An operational assignment is required' using errcode = '42501';
  end if;

  if v_enrollment.status = 'invited' then
    v_allowed := p_next_status in ('enrolled','withdrawn') and p_progress_percent = 0;
  elsif v_enrollment.status = 'enrolled' then
    v_allowed := (p_next_status = 'in_progress' and p_progress_percent < 100)
      or (p_next_status = 'withdrawn' and p_progress_percent = v_enrollment.progress_percent);
  elsif v_enrollment.status = 'in_progress' then
    v_allowed := (p_next_status = 'in_progress' and p_progress_percent < 100)
      or (p_next_status = 'completed' and p_progress_percent = 100)
      or (p_next_status = 'withdrawn' and p_progress_percent = v_enrollment.progress_percent);
  end if;

  if not v_allowed then
    raise exception 'Training enrolment transition is not permitted' using errcode = '42501';
  end if;

  perform pg_catalog.set_config('app.academy_enrollment_transition','on',true);

  update public.client_training_enrollments
  set status = p_next_status,
      progress_percent = p_progress_percent,
      started_at = case when p_next_status in ('in_progress','completed') then coalesce(started_at, now()) else started_at end,
      completed_at = case when p_next_status = 'completed' then now() else null end,
      completed_by = case when p_next_status = 'completed' then p_actor_user_id else null end,
      updated_by = p_actor_user_id,
      updated_at = now()
  where id = p_enrollment_id
  returning * into v_enrollment;

  perform pg_catalog.set_config('app.academy_enrollment_transition','off',true);

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id, metadata, correlation_id
  )
  values (
    v_enrollment.client_id, p_actor_user_id, 'academy.enrollment.status_changed',
    'training_enrollment', v_enrollment.id::text,
    jsonb_build_object('next_status', v_enrollment.status, 'progress_percent', v_enrollment.progress_percent),
    coalesce(p_correlation_id, gen_random_uuid())
  );

  return jsonb_build_object(
    'id', v_enrollment.id,
    'client_id', v_enrollment.client_id,
    'status', v_enrollment.status,
    'progress_percent', v_enrollment.progress_percent,
    'completed_by', v_enrollment.completed_by,
    'completed_at', v_enrollment.completed_at,
    'correlation_id', coalesce(p_correlation_id, gen_random_uuid())
  );
end;
$function$;
revoke all on function public.client_training_enrollment_transition(uuid,text,numeric,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.client_training_enrollment_transition(uuid,text,numeric,uuid,uuid)
  to service_role;
