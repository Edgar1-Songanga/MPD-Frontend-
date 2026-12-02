-- Tenant-scoped operational foundations for Payroll, Academy, Compliance,
-- Offshore, CV services and external integrations.
-- No payroll rules, personal profiles, documents, credentials or client data are seeded.

create table public.client_payroll_periods (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  period_code text not null check (length(btrim(period_code)) between 2 and 40),
  starts_on date not null,
  ends_on date not null,
  currency_code char(3) not null default 'AOA',
  status text not null default 'draft'
    check (status in ('draft','review','approved','processing','processed','closed','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, period_code),
  check (ends_on >= starts_on)
);
create index client_payroll_periods_client_status_idx
  on public.client_payroll_periods(client_id, status, starts_on desc);

create table public.client_payroll_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  payroll_period_id uuid not null,
  employee_id uuid not null,
  item_code text not null check (length(btrim(item_code)) between 2 and 80),
  item_type text not null check (item_type in ('earning','deduction','employer_contribution')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency_code char(3) not null default 'AOA',
  description text not null default '' check (length(description) <= 500),
  status text not null default 'draft'
    check (status in ('draft','review','approved','processed','reversed')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, payroll_period_id)
    references public.client_payroll_periods(client_id, id) on delete restrict,
  foreign key (client_id, employee_id)
    references public.client_employees(client_id, id) on delete restrict,
  unique (payroll_period_id, employee_id, item_code)
);
create index client_payroll_items_client_period_idx
  on public.client_payroll_items(client_id, payroll_period_id, employee_id);

create table public.client_training_programs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  program_code text not null check (length(btrim(program_code)) between 2 and 80),
  title text not null check (length(btrim(title)) between 2 and 180),
  description text not null default '' check (length(description) <= 5000),
  delivery_mode text not null default 'in_person'
    check (delivery_mode in ('online','in_person','hybrid')),
  status text not null default 'draft'
    check (status in ('draft','published','archived','cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  capacity integer check (capacity is null or capacity between 1 and 100000),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, program_code),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index client_training_programs_client_status_idx
  on public.client_training_programs(client_id, status, starts_at);

create table public.client_training_enrollments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  program_id uuid not null,
  employee_id uuid not null,
  status text not null default 'invited'
    check (status in ('invited','enrolled','in_progress','completed','withdrawn')),
  progress_percent numeric(5,2) not null default 0
    check (progress_percent between 0 and 100),
  invited_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, program_id)
    references public.client_training_programs(client_id, id) on delete restrict,
  foreign key (client_id, employee_id)
    references public.client_employees(client_id, id) on delete restrict,
  unique (program_id, employee_id)
);
create index client_training_enrollments_client_status_idx
  on public.client_training_enrollments(client_id, status, created_at desc);

create table public.client_compliance_obligations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  obligation_key text not null check (length(btrim(obligation_key)) between 2 and 100),
  title text not null check (length(btrim(title)) between 2 and 180),
  description text not null default '' check (length(description) <= 5000),
  due_on date,
  status text not null default 'open'
    check (status in ('open','in_progress','fulfilled','overdue','waived')),
  risk_level text not null default 'medium'
    check (risk_level in ('low','medium','high','critical')),
  assigned_operator_user_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, obligation_key)
);
create index client_compliance_obligations_client_due_idx
  on public.client_compliance_obligations(client_id, status, due_on);

create table public.client_compliance_evidence (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  obligation_id uuid not null,
  storage_bucket text not null default 'client-private',
  storage_path text not null check (length(btrim(storage_path)) between 1 and 500),
  status text not null default 'pending_review'
    check (status in ('pending_review','accepted','rejected','superseded')),
  uploaded_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, obligation_id)
    references public.client_compliance_obligations(client_id, id) on delete restrict,
  unique (storage_bucket, storage_path)
);
create index client_compliance_evidence_client_status_idx
  on public.client_compliance_evidence(client_id, status, created_at desc);

create table public.client_offshore_assignments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  employee_id uuid not null,
  project_code text not null check (length(btrim(project_code)) between 2 and 80),
  project_name text not null check (length(btrim(project_name)) between 2 and 180),
  destination_country char(2) not null,
  location text not null check (length(btrim(location)) between 2 and 180),
  starts_on date not null,
  ends_on date,
  status text not null default 'planned'
    check (status in ('planned','active','on_leave','completed','cancelled')),
  rotation_on_days integer check (rotation_on_days is null or rotation_on_days between 1 and 365),
  rotation_off_days integer check (rotation_off_days is null or rotation_off_days between 0 and 365),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, employee_id)
    references public.client_employees(client_id, id) on delete restrict,
  check (ends_on is null or ends_on >= starts_on)
);
create index client_offshore_assignments_client_status_idx
  on public.client_offshore_assignments(client_id, status, starts_on);

create table public.client_offshore_rotations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  assignment_id uuid not null,
  rotation_number integer not null check (rotation_number > 0),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'planned'
    check (status in ('planned','active','completed','cancelled')),
  travel_status text not null default 'pending'
    check (travel_status in ('pending','booked','confirmed','completed','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, assignment_id)
    references public.client_offshore_assignments(client_id, id) on delete restrict,
  unique (assignment_id, rotation_number),
  check (ends_on >= starts_on)
);
create index client_offshore_rotations_client_dates_idx
  on public.client_offshore_rotations(client_id, starts_on, ends_on);

create table public.client_cv_profiles (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  subject_name text not null check (length(btrim(subject_name)) between 2 and 180),
  contact_email text check (contact_email is null or length(contact_email) <= 254),
  contact_phone text check (contact_phone is null or length(contact_phone) <= 40),
  target_role text not null check (length(btrim(target_role)) between 2 and 180),
  profile_data jsonb not null default '{}'::jsonb check (jsonb_typeof(profile_data) = 'object'),
  consent_status text not null check (consent_status in ('granted','withdrawn')),
  consent_at timestamptz not null,
  consent_reference text not null check (length(btrim(consent_reference)) between 1 and 300),
  retention_until date not null,
  status text not null default 'draft'
    check (status in ('draft','review','approved','delivered','archived')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  check (retention_until >= consent_at::date),
  check (consent_status <> 'withdrawn' or status = 'archived')
);
create index client_cv_profiles_client_status_idx
  on public.client_cv_profiles(client_id, status, retention_until);

create table public.client_integrations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  provider_key text not null check (length(btrim(provider_key)) between 2 and 100),
  display_name text not null check (length(btrim(display_name)) between 2 and 180),
  direction text not null check (direction in ('inbound','outbound','bidirectional')),
  status text not null default 'pending'
    check (status in ('pending','active','paused','error','revoked')),
  auth_mode text not null check (auth_mode in ('oauth2','api_key','mtls','webhook','private_network')),
  credentials_secret_ref text not null check (length(btrim(credentials_secret_ref)) between 1 and 300),
  configuration jsonb not null default '{}'::jsonb check (jsonb_typeof(configuration) = 'object'),
  last_sync_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, provider_key)
);
create index client_integrations_client_status_idx
  on public.client_integrations(client_id, status);

create table public.client_integration_runs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  integration_id uuid not null,
  direction text not null check (direction in ('inbound','outbound')),
  status text not null default 'queued'
    check (status in ('queued','running','succeeded','failed','retry','dead_letter','cancelled')),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 200),
  correlation_id uuid not null default gen_random_uuid(),
  records_processed integer not null default 0 check (records_processed >= 0),
  failure_code text check (failure_code is null or length(failure_code) <= 100),
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, integration_id)
    references public.client_integrations(client_id, id) on delete restrict,
  unique (integration_id, idempotency_key)
);
create index client_integration_runs_client_status_idx
  on public.client_integration_runs(client_id, status, created_at desc);

create or replace function private.enqueue_client_service_request_automation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
  v_definition record;
begin
  v_event_type := new.request_type || '.submitted';

  for v_definition in
    select ad.automation_id, ad.version, ad.approval_policy
    from public.automation_definitions ad
    where ad.module = split_part(new.request_type, '.', 1)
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
      'service_request',
      new.id::text,
      md5(v_event_type || ':' || new.id::text || ':' || v_definition.automation_id || ':' || v_definition.version::text),
      new.correlation_id,
      jsonb_build_object(
        'automationId', v_definition.automation_id,
        'automationVersion', v_definition.version,
        'triggerType', 'EVENT',
        'requestedBy', new.requested_by,
        'input', jsonb_build_object(
          'serviceRequestId', new.id,
          'requestType', new.request_type,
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
revoke all on function private.enqueue_client_service_request_automation() from public, anon, authenticated;

create trigger client_service_request_automation_after_insert
after insert on public.client_service_requests
for each row execute function private.enqueue_client_service_request_automation();

create or replace function private.has_client_module_read(p_client_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    case
      when p_module = 'integrations' then
        private.has_client_operator_access(p_client_id, 'read')
        or private.has_platform_permission('clients.manage')
      when p_module = 'academy' then
        private.has_client_role(p_client_id, array['owner','admin','approver','viewer'])
        or private.has_client_operator_access(p_client_id, 'read')
        or private.has_platform_permission('clients.manage')
      else
        private.has_client_role(p_client_id, array['owner','admin','approver'])
        or private.has_client_operator_access(p_client_id, 'read')
        or private.has_platform_permission('clients.manage')
    end
$function$;
revoke all on function private.has_client_module_read(uuid, text) from public, anon;
grant execute on function private.has_client_module_read(uuid, text) to authenticated;

create or replace function private.has_client_module_write(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.has_client_operator_access(p_client_id, 'operate')
    or private.has_platform_permission('clients.manage')
$function$;
revoke all on function private.has_client_module_write(uuid) from public, anon;
grant execute on function private.has_client_module_write(uuid) to authenticated;

create or replace function private.refresh_client_domain_correlation()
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
revoke all on function private.refresh_client_domain_correlation() from public, anon, authenticated;

create or replace function private.audit_client_domain_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb := to_jsonb(new);
  v_actor uuid;
  v_client_id uuid;
  v_record_id text;
  v_correlation_id uuid;
begin
  v_actor := coalesce(nullif(v_row ->> 'updated_by','')::uuid, nullif(v_row ->> 'created_by','')::uuid);
  v_client_id := (v_row ->> 'client_id')::uuid;
  v_record_id := v_row ->> 'id';
  v_correlation_id := coalesce(nullif(v_row ->> 'correlation_id','')::uuid, gen_random_uuid());

  insert into public.client_audit_logs (
    client_id, actor_user_id, action, resource_type, resource_id, metadata, correlation_id
  )
  values (
    v_client_id,
    v_actor,
    tg_argv[0] || case when tg_op = 'INSERT' then '.created' else '.updated' end,
    tg_argv[1],
    v_record_id,
    jsonb_build_object('source_table', tg_table_name),
    v_correlation_id
  );
  return new;
end;
$function$;
revoke all on function private.audit_client_domain_record() from public, anon, authenticated;

create or replace function private.enqueue_client_domain_automation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb := to_jsonb(new);
  v_client_id uuid;
  v_record_id text;
  v_actor uuid;
  v_correlation_id uuid;
  v_event_type text;
  v_definition record;
begin
  v_client_id := (v_row ->> 'client_id')::uuid;
  v_record_id := v_row ->> 'id';
  v_actor := coalesce(nullif(v_row ->> 'updated_by','')::uuid, nullif(v_row ->> 'created_by','')::uuid);
  v_correlation_id := coalesce(nullif(v_row ->> 'correlation_id','')::uuid, gen_random_uuid());
  v_event_type := tg_argv[1] || case when tg_op = 'INSERT' then '.created' else '.updated' end;

  for v_definition in
    select ad.automation_id, ad.version, ad.approval_policy
    from public.automation_definitions ad
    where ad.module = tg_argv[0]
      and ad.trigger_type = 'EVENT'
      and ad.is_enabled = true
      and ad.definition ->> 'eventType' = v_event_type
  loop
    insert into public.automation_outbox (
      client_id, event_type, aggregate_type, aggregate_id,
      idempotency_key, correlation_id, payload
    )
    values (
      v_client_id,
      'automation.requested',
      tg_argv[0],
      v_record_id,
      md5(v_event_type || ':' || v_record_id || ':' || (v_row ->> 'updated_at') || ':' ||
        v_definition.automation_id || ':' || v_definition.version::text),
      v_correlation_id,
      jsonb_build_object(
        'automationId', v_definition.automation_id,
        'automationVersion', v_definition.version,
        'triggerType', 'EVENT',
        'requestedBy', v_actor,
        'input', jsonb_build_object('recordId', v_record_id, 'eventType', v_event_type),
        'approvalRequired', v_definition.approval_policy <> 'NONE',
        'approvalReason', 'Approval required for ' || v_event_type
      )
    )
    on conflict (client_id, event_type, idempotency_key) do nothing;
  end loop;

  return new;
end;
$function$;
revoke all on function private.enqueue_client_domain_automation() from public, anon, authenticated;

do $function$
declare
  item record;
begin
  for item in
    select * from (values
      ('client_payroll_periods','payroll','payroll.period','payroll_period'),
      ('client_payroll_items','payroll','payroll.item','payroll_item'),
      ('client_training_programs','academy','academy.program','training_program'),
      ('client_training_enrollments','academy','academy.enrollment','training_enrollment'),
      ('client_compliance_obligations','compliance','compliance.obligation','compliance_obligation'),
      ('client_compliance_evidence','compliance','compliance.evidence','compliance_evidence'),
      ('client_offshore_assignments','offshore','offshore.assignment','offshore_assignment'),
      ('client_offshore_rotations','offshore','offshore.rotation','offshore_rotation'),
      ('client_cv_profiles','cv_builder','cv.profile','cv_profile'),
      ('client_integrations','integrations','integration.connection','integration_connection'),
      ('client_integration_runs','integrations','integration.run','integration_run')
    ) as modules(table_name,module_key,event_prefix,resource_type)
  loop
    execute format('alter table public.%I enable row level security', item.table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.has_client_module_read(client_id, %L))',
      item.table_name || '_read_scoped', item.table_name, item.module_key
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.has_client_module_write(client_id))',
      item.table_name || '_insert_operator', item.table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.has_client_module_write(client_id)) with check (private.has_client_module_write(client_id))',
      item.table_name || '_update_operator', item.table_name
    );
    execute format(
      'grant select, insert, update on public.%I to authenticated',
      item.table_name
    );
    execute format('grant all on public.%I to service_role', item.table_name);
    execute format(
      'revoke delete on public.%I from authenticated',
      item.table_name
    );
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      item.table_name || '_set_updated_at', item.table_name
    );
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.refresh_client_domain_correlation()',
      item.table_name || '_refresh_correlation', item.table_name
    );
    execute format(
      'create trigger %I after insert or update on public.%I for each row execute function private.audit_client_domain_record(%L, %L)',
      item.table_name || '_audit', item.table_name, item.module_key, item.resource_type
    );
    execute format(
      'create trigger %I after insert or update on public.%I for each row execute function private.enqueue_client_domain_automation(%L, %L)',
      item.table_name || '_automation', item.table_name, item.module_key, item.event_prefix
    );
  end loop;
end;
$function$;

-- No legal payroll formulas, tax rates, private credentials, CV profiles,
-- evidence documents or client operational records are seeded.
