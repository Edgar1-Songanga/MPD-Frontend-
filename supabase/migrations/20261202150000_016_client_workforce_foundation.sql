-- Client-scoped Workforce records. No employee data is seeded.
-- Canonical records are operated by assigned Magestade operators; client members are read-only.

create table public.client_employees (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  employee_number text not null check (length(btrim(employee_number)) between 2 and 40),
  first_name text not null check (length(btrim(first_name)) between 1 and 100),
  last_name text not null check (length(btrim(last_name)) between 1 and 100),
  work_email text check (work_email is null or length(work_email) <= 254),
  phone text check (phone is null or length(phone) <= 40),
  department text not null check (length(btrim(department)) between 1 and 120),
  job_title text not null check (length(btrim(job_title)) between 1 and 120),
  start_date date not null,
  end_date date,
  employment_status text not null default 'draft'
    check (employment_status in ('draft','active','on_leave','suspended','terminated')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, employee_number),
  unique (client_id, work_email),
  check (end_date is null or end_date >= start_date)
);
create index client_employees_client_status_idx
  on public.client_employees(client_id, employment_status, last_name, first_name);
create index client_employees_client_department_idx
  on public.client_employees(client_id, department, job_title);

create table public.client_attendance_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  employee_id uuid not null,
  work_date date not null,
  clock_in timestamptz,
  clock_out timestamptz,
  break_minutes integer not null default 0 check (break_minutes between 0 and 1440),
  attendance_status text not null
    check (attendance_status in ('present','absent','leave','remote','holiday')),
  source text not null default 'manual'
    check (source in ('manual','import','integration')),
  notes text not null default '' check (length(notes) <= 1000),
  recorded_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, employee_id)
    references public.client_employees(client_id, id) on delete restrict,
  unique (client_id, employee_id, work_date),
  check (clock_out is null or clock_in is null or clock_out >= clock_in)
);
create index client_attendance_client_date_idx
  on public.client_attendance_entries(client_id, work_date desc);
create index client_attendance_employee_date_idx
  on public.client_attendance_entries(employee_id, work_date desc);

create or replace function private.validate_attendance_employee_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_employment_status text;
begin
  select e.employment_status into v_employment_status
  from public.client_employees e
  where e.client_id = new.client_id
    and e.id = new.employee_id;

  if v_employment_status is null or v_employment_status not in ('active','on_leave') then
    raise exception 'Attendance can only be recorded for active or on-leave employees'
      using errcode = '23514';
  end if;

  if v_employment_status = 'on_leave'
     and new.attendance_status not in ('leave','holiday') then
    raise exception 'On-leave employees cannot be marked present or remote'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;
revoke all on function private.validate_attendance_employee_status() from public, anon, authenticated;

create trigger client_attendance_validate_employee_status
before insert or update on public.client_attendance_entries
for each row execute function private.validate_attendance_employee_status();

create or replace function private.refresh_client_attendance_correlation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.correlation_id := gen_random_uuid();
  return new;
end;
$function$;
revoke all on function private.refresh_client_attendance_correlation() from public, anon, authenticated;

create trigger client_attendance_correlation_before_update
before update on public.client_attendance_entries
for each row execute function private.refresh_client_attendance_correlation();

create or replace function private.audit_client_attendance_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id, metadata, correlation_id
  )
  values (
    new.client_id,
    new.recorded_by,
    case when tg_op = 'INSERT' then 'workforce.attendance.created' else 'workforce.attendance.updated' end,
    'attendance',
    new.id::text,
    jsonb_build_object(
      'employee_id', new.employee_id,
      'work_date', new.work_date,
      'attendance_status', new.attendance_status
    ),
    new.correlation_id
  );
  return new;
end;
$function$;
revoke all on function private.audit_client_attendance_change() from public, anon, authenticated;

create trigger client_attendance_audit_after_change
after insert or update on public.client_attendance_entries
for each row execute function private.audit_client_attendance_change();

create or replace function private.enqueue_workforce_attendance_automation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
  v_definition record;
begin
  v_event_type := case
    when tg_op = 'INSERT' then 'workforce.attendance.created'
    else 'workforce.attendance.updated'
  end;

  for v_definition in
    select ad.automation_id, ad.version, ad.approval_policy
    from public.automation_definitions ad
    where ad.module = 'workforce'
      and ad.trigger_type = 'EVENT'
      and ad.is_enabled = true
      and ad.definition ->> 'eventType' = v_event_type
  loop
    insert into public.automation_outbox (
      client_id, event_type, aggregate_type, aggregate_id,
      idempotency_key, correlation_id, payload
    )
    values (
      new.client_id,
      'automation.requested',
      'attendance',
      new.id::text,
      v_event_type || ':' || new.id::text || ':' || new.updated_at::text || ':' ||
        v_definition.automation_id || ':' || v_definition.version::text,
      new.correlation_id,
      jsonb_build_object(
        'automationId', v_definition.automation_id,
        'automationVersion', v_definition.version,
        'triggerType', 'EVENT',
        'requestedBy', new.recorded_by,
        'input', jsonb_build_object(
          'attendanceId', new.id,
          'employeeId', new.employee_id,
          'eventType', v_event_type
        ),
        'approvalRequired', v_definition.approval_policy <> 'NONE',
        'approvalReason', 'Approval required for ' || v_event_type
      )
    )
    on conflict (client_id, event_type, idempotency_key) do nothing;
  end loop;

  return new;
end;
$function$;
revoke all on function private.enqueue_workforce_attendance_automation() from public, anon, authenticated;

create trigger client_attendance_automation_after_change
after insert or update on public.client_attendance_entries
for each row execute function private.enqueue_workforce_attendance_automation();

create or replace function private.has_client_role(
  p_client_id uuid,
  p_allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.client_memberships cm
    where cm.client_id = p_client_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role = any(p_allowed_roles)
  )
$function$;
revoke all on function private.has_client_role(uuid, text[]) from public, anon;
grant execute on function private.has_client_role(uuid, text[]) to authenticated;

create trigger client_employees_set_updated_at
before update on public.client_employees
for each row execute function public.set_updated_at();
create trigger client_attendance_entries_set_updated_at
before update on public.client_attendance_entries
for each row execute function public.set_updated_at();

create or replace function private.refresh_client_employee_correlation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.correlation_id := gen_random_uuid();
  return new;
end;
$function$;
revoke all on function private.refresh_client_employee_correlation() from public, anon, authenticated;

create trigger client_employee_correlation_before_update
before update on public.client_employees
for each row execute function private.refresh_client_employee_correlation();

create or replace function private.audit_client_employee_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id, metadata, correlation_id
  )
  values (
    new.client_id,
    coalesce(new.updated_by, new.created_by),
    case when tg_op = 'INSERT' then 'workforce.employee.created' else 'workforce.employee.updated' end,
    'employee',
    new.id::text,
    jsonb_build_object('employee_number', new.employee_number),
    new.correlation_id
  );
  return new;
end;
$function$;
revoke all on function private.audit_client_employee_change() from public, anon, authenticated;

create trigger client_employee_audit_after_change
after insert or update on public.client_employees
for each row execute function private.audit_client_employee_change();

create or replace function private.enqueue_workforce_employee_automation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
  v_definition record;
begin
  v_event_type := case
    when tg_op = 'INSERT' then 'workforce.employee.created'
    else 'workforce.employee.updated'
  end;

  for v_definition in
    select ad.automation_id, ad.version, ad.approval_policy
    from public.automation_definitions ad
    where ad.module = 'workforce'
      and ad.trigger_type = 'EVENT'
      and ad.is_enabled = true
      and ad.definition ->> 'eventType' = v_event_type
  loop
    insert into public.automation_outbox (
      client_id, event_type, aggregate_type, aggregate_id,
      idempotency_key, correlation_id, payload
    )
    values (
      new.client_id,
      'automation.requested',
      'employee',
      new.id::text,
      v_event_type || ':' || new.id::text || ':' || new.updated_at::text || ':' ||
        v_definition.automation_id || ':' || v_definition.version::text,
      new.correlation_id,
      jsonb_build_object(
        'automationId', v_definition.automation_id,
        'automationVersion', v_definition.version,
        'triggerType', 'EVENT',
        'requestedBy', coalesce(new.updated_by, new.created_by),
        'input', jsonb_build_object('employeeId', new.id, 'eventType', v_event_type),
        'approvalRequired', v_definition.approval_policy <> 'NONE',
        'approvalReason', 'Approval required for ' || v_event_type
      )
    )
    on conflict (client_id, event_type, idempotency_key) do nothing;
  end loop;

  return new;
end;
$function$;
revoke all on function private.enqueue_workforce_employee_automation() from public, anon, authenticated;

create trigger client_employee_automation_after_change
after insert or update on public.client_employees
for each row execute function private.enqueue_workforce_employee_automation();

alter table public.client_employees enable row level security;
alter table public.client_attendance_entries enable row level security;

create policy client_employees_read_scoped
on public.client_employees for select to authenticated
using (
  private.has_client_role(client_id, array['owner','admin','approver'])
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('clients.manage')
);
create policy client_employees_insert_operator
on public.client_employees for insert to authenticated
with check (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
);
create policy client_employees_update_operator
on public.client_employees for update to authenticated
using (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
)
with check (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
);

create policy client_attendance_read_scoped
on public.client_attendance_entries for select to authenticated
using (
  private.has_client_role(client_id, array['owner','admin','approver'])
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('clients.manage')
);
create policy client_attendance_insert_operator
on public.client_attendance_entries for insert to authenticated
with check (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
);
create policy client_attendance_update_operator
on public.client_attendance_entries for update to authenticated
using (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
)
with check (
  private.has_client_operator_access(client_id, 'operate')
  or private.has_platform_permission('clients.manage')
);

grant select, insert, update on public.client_employees,
  public.client_attendance_entries to authenticated;
grant all on public.client_employees, public.client_attendance_entries to service_role;
revoke delete on public.client_employees, public.client_attendance_entries from authenticated;

-- No employee, attendance or payroll data is seeded by this migration.
