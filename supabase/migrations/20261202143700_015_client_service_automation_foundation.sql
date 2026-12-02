-- Client tenancy, contracted services and durable automation foundation.
-- Staged for review only. This migration has not been applied to the live database.

create table public.client_organizations (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check (length(btrim(legal_name)) between 2 and 200),
  display_name text not null check (length(btrim(display_name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  country_code char(2) not null default 'AO' check (country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'Africa/Luanda',
  status text not null default 'onboarding'
    check (status in ('onboarding','active','suspended','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.client_memberships (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role in ('owner','admin','approver','viewer')),
  status text not null default 'invited' check (status in ('invited','active','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, user_id)
);
create index client_memberships_user_status_idx
  on public.client_memberships(user_id, status, client_id);

create table public.client_operator_assignments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  operator_user_id uuid not null references auth.users(id) on delete restrict,
  access_level text not null check (access_level in ('read','operate','approve')),
  status text not null default 'active' check (status in ('active','suspended')),
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, operator_user_id)
);
create index client_operator_assignments_operator_status_idx
  on public.client_operator_assignments(operator_user_id, status, client_id);

create table public.service_catalog (
  service_key text primary key check (service_key ~ '^[a-z][a-z0-9_]*$'),
  display_name text not null,
  description text not null default '',
  availability text not null default 'planned'
    check (availability in ('planned','available','paused')),
  requires_approval boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_contracts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  contract_number text not null unique,
  status text not null default 'draft'
    check (status in ('draft','pending_signature','active','suspended','expired','terminated')),
  starts_at date,
  ends_at date,
  signed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index service_contracts_client_status_idx
  on public.service_contracts(client_id, status);

create table public.contract_services (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.service_contracts(id) on delete restrict,
  service_key text not null references public.service_catalog(service_key) on delete restrict,
  status text not null default 'active' check (status in ('active','suspended','completed')),
  configuration jsonb not null default '{}'::jsonb
    check (jsonb_typeof(configuration) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contract_id, service_key)
);
create index contract_services_contract_status_idx
  on public.contract_services(contract_id, status);

create table public.client_service_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  contract_service_id uuid not null references public.contract_services(id) on delete restrict,
  requested_by uuid not null references auth.users(id) on delete restrict,
  request_type text not null check (request_type ~ '^[a-z][a-z0-9_.-]{1,79}$'),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  correlation_id uuid not null default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 3 and 180),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'submitted'
    check (status in ('submitted','triaged','in_progress','waiting_client','awaiting_approval','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, idempotency_key)
);
create index client_service_requests_client_created_idx
  on public.client_service_requests(client_id, created_at desc);
create index client_service_requests_status_created_idx
  on public.client_service_requests(status, created_at);

create table public.client_audit_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  resource_type text not null,
  resource_id text,
  outcome text not null default 'success' check (outcome in ('success','failure','blocked')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  correlation_id uuid not null,
  created_at timestamptz not null default now()
);
create index client_audit_logs_client_created_idx
  on public.client_audit_logs(client_id, created_at desc);

create table public.client_deliverables (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  service_request_id uuid not null references public.client_service_requests(id) on delete restrict,
  title text not null check (length(btrim(title)) between 2 and 180),
  description text not null default '' check (length(description) <= 5000),
  storage_bucket text not null,
  storage_path text not null,
  content_type text not null,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'draft' check (status in ('draft','review','available','withdrawn')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (client_id, storage_bucket, storage_path),
  check ((status = 'available' and published_at is not null) or status <> 'available')
);
create index client_deliverables_client_published_idx
  on public.client_deliverables(client_id, published_at desc)
  where status = 'available';

create table public.automation_definitions (
  automation_id text not null check (automation_id ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  version integer not null check (version > 0),
  module text not null check (module ~ '^[a-z][a-z0-9_]{1,59}$'),
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  approval_policy text not null default 'REQUIRED'
    check (approval_policy in ('NONE','REQUIRED','CONDITIONAL')),
  retry_policy jsonb not null check (
    jsonb_typeof(retry_policy) = 'object'
    and retry_policy ? 'maxAttempts'
    and retry_policy ? 'initialDelayMs'
    and retry_policy ? 'maxDelayMs'
  ),
  definition jsonb not null default '{}'::jsonb check (jsonb_typeof(definition) = 'object'),
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (automation_id, version)
);

create table public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  automation_id text not null,
  automation_version integer not null,
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  correlation_id uuid not null,
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  requested_by uuid references auth.users(id) on delete set null,
  status text not null default 'queued'
    check (status in ('queued','running','waiting_approval','retry_scheduled','succeeded','failed','cancelled')),
  approval_required boolean not null default false,
  attempt integer not null default 0 check (attempt >= 0),
  max_attempts integer not null check (max_attempts between 1 and 20),
  retry_policy jsonb not null check (jsonb_typeof(retry_policy) = 'object'),
  input jsonb not null default '{}'::jsonb check (jsonb_typeof(input) = 'object'),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  failure_code text,
  next_attempt_at timestamptz,
  locked_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (automation_id, automation_version)
    references public.automation_definitions(automation_id, version) on delete restrict,
  unique (client_id, automation_id, idempotency_key)
);
create index automation_executions_ready_idx
  on public.automation_executions(status, next_attempt_at, created_at)
  where status in ('queued','retry_scheduled');
create index automation_executions_client_created_idx
  on public.automation_executions(client_id, created_at desc);
create index automation_executions_correlation_idx
  on public.automation_executions(correlation_id);

create table public.automation_execution_attempts (
  id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.automation_executions(id) on delete restrict,
  attempt_number integer not null check (attempt_number > 0),
  status text not null check (status in ('running','succeeded','failed','timed_out')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  failure_code text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  unique (execution_id, attempt_number)
);

create table public.automation_approvals (
  id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.automation_executions(id) on delete restrict,
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  requested_approver uuid references auth.users(id) on delete set null,
  decision text not null default 'pending'
    check (decision in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (execution_id),
  check ((decision = 'pending' and decided_at is null) or (decision <> 'pending' and decided_at is not null))
);
create index automation_approvals_client_decision_idx
  on public.automation_approvals(client_id, decision, created_at desc);

create table public.automation_outbox (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.client_organizations(id) on delete restrict,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  aggregate_type text not null,
  aggregate_id text not null,
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  correlation_id uuid not null,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending'
    check (status in ('pending','processing','processed','retry','dead_letter')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  processed_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique (client_id, event_type, idempotency_key)
);
create index automation_outbox_dispatch_idx
  on public.automation_outbox(status, available_at, created_at)
  where status in ('pending','retry','processing');

create or replace function private.validate_client_service_request_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_service_key text;
begin
  select cs.service_key into v_service_key
  from public.contract_services cs
  where cs.id = new.contract_service_id;

  if v_service_key is null or split_part(new.request_type, '.', 1) <> v_service_key then
    raise exception 'Request type does not match the contracted service'
      using errcode = '22023';
  end if;

  return new;
end;
$function$;
revoke all on function private.validate_client_service_request_type() from public, anon, authenticated;

create trigger client_service_request_validate_type
before insert on public.client_service_requests
for each row execute function private.validate_client_service_request_type();

create or replace function private.audit_client_service_request_created()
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
    new.requested_by,
    'client_request.submitted',
    'service_request',
    new.id::text,
    jsonb_build_object('request_type', new.request_type),
    new.correlation_id
  );
  return new;
end;
$function$;
revoke all on function private.audit_client_service_request_created() from public, anon, authenticated;

create trigger client_service_request_audit_after_insert
after insert on public.client_service_requests
for each row execute function private.audit_client_service_request_created();

-- Consistent updated_at handling.
create trigger client_organizations_set_updated_at before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger client_operator_assignments_set_updated_at before update on public.client_operator_assignments
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at before update on public.automation_executions
for each row execute function public.set_updated_at();

-- The SECURITY DEFINER helper is isolated in the private schema and uses verified auth.uid().
create or replace function private.is_active_client_member(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_memberships cm
    where cm.client_id = p_client_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
  )
$$;
revoke all on function private.is_active_client_member(uuid) from public, anon;
grant execute on function private.is_active_client_member(uuid) to authenticated;

create or replace function private.can_submit_client_request(p_client_id uuid)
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
      and cm.role in ('owner','admin','approver')
  )
$function$;
revoke all on function private.can_submit_client_request(uuid) from public, anon;
grant execute on function private.can_submit_client_request(uuid) to authenticated;

create or replace function private.has_client_operator_access(
  p_client_id uuid,
  p_required_level text default 'read'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_operator_assignments coa
    join public.platform_admins pa
      on pa.user_id = coa.operator_user_id
     and pa.status = 'active'
    where coa.client_id = p_client_id
      and coa.operator_user_id = (select auth.uid())
      and coa.status = 'active'
      and case p_required_level
        when 'read' then coa.access_level in ('read','operate','approve')
        when 'operate' then coa.access_level in ('operate','approve')
        when 'approve' then coa.access_level = 'approve'
        else false
      end
  )
$$;
revoke all on function private.has_client_operator_access(uuid, text) from public, anon;
grant execute on function private.has_client_operator_access(uuid, text) to authenticated;

insert into public.platform_permissions
  (permission_key, resource, action, description, is_sensitive)
values
  ('clients.read','clients','read','Read client organisations and memberships',true),
  ('clients.manage','clients','manage','Manage client organisations and memberships',true),
  ('contracts.read','contracts','read','Read client service contracts',true),
  ('contracts.manage','contracts','manage','Manage client service contracts',true),
  ('service_requests.read','service_requests','read','Read and operate client service requests',true),
  ('service_requests.manage','service_requests','manage','Manage client service requests',true),
  ('automation.read','automation','read','Inspect automation executions and approvals',true),
  ('automation.manage','automation','manage','Manage automation definitions and execution controls',true)
on conflict (permission_key) do update
set resource = excluded.resource, action = excluded.action,
    description = excluded.description, is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.client_operator_assignments enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;
alter table public.client_audit_logs enable row level security;
alter table public.client_deliverables enable row level security;

create policy client_organizations_read_scoped on public.client_organizations
for select to authenticated using (
  private.is_active_client_member(id)
  or private.has_client_operator_access(id, 'read')
  or private.has_platform_permission('clients.read')
);
create policy client_memberships_read_scoped on public.client_memberships
for select to authenticated using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('clients.read')
);
create policy service_catalog_read_authenticated on public.service_catalog
for select to authenticated using (true);
create policy service_contracts_read_scoped on public.service_contracts
for select to authenticated using (
  private.is_active_client_member(client_id)
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('contracts.read')
);
create policy contract_services_read_scoped on public.contract_services
for select to authenticated using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (private.is_active_client_member(sc.client_id)
        or private.has_client_operator_access(sc.client_id, 'read')
        or private.has_platform_permission('contracts.read'))
  )
);
create policy client_service_requests_read_scoped on public.client_service_requests
for select to authenticated using (
  private.is_active_client_member(client_id)
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('service_requests.read')
);
create policy client_audit_logs_read_scoped on public.client_audit_logs
for select to authenticated using (
  private.is_active_client_member(client_id)
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('clients.read')
);
create policy client_deliverables_read_scoped on public.client_deliverables
for select to authenticated using (
  status = 'available'
  and (private.is_active_client_member(client_id)
    or private.has_client_operator_access(client_id, 'read')
    or private.has_platform_permission('clients.read'))
);
create policy client_service_requests_create_scoped on public.client_service_requests
for insert to authenticated with check (
  requested_by = (select auth.uid())
  and private.can_submit_client_request(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    join public.service_catalog catalog on catalog.service_key = cs.service_key
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and co.status = 'active'
      and catalog.availability = 'available'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests, public.client_audit_logs, public.client_deliverables
to authenticated;
grant insert (client_id, contract_service_id, requested_by, request_type, idempotency_key, title, description)
  on public.client_service_requests to authenticated;
revoke all on public.client_operator_assignments from anon, authenticated;
grant all on public.client_operator_assignments to service_role;
revoke all on public.client_audit_logs, public.client_deliverables from anon;
grant all on public.client_audit_logs, public.client_deliverables to service_role;

-- Raw workflow payloads and execution internals are never exposed to client sessions.
alter table public.automation_definitions enable row level security;
alter table public.automation_executions enable row level security;
alter table public.automation_execution_attempts enable row level security;
alter table public.automation_approvals enable row level security;
alter table public.automation_outbox enable row level security;
revoke all on public.automation_definitions, public.automation_executions,
  public.automation_execution_attempts, public.automation_approvals,
  public.automation_outbox from anon, authenticated;
grant all on public.automation_definitions, public.automation_executions,
  public.automation_execution_attempts, public.automation_approvals,
  public.automation_outbox to service_role;

create or replace function public.create_automation_execution(
  p_client_id uuid,
  p_automation_id text,
  p_automation_version integer,
  p_idempotency_key text,
  p_correlation_id uuid,
  p_trigger_type text,
  p_requested_by uuid,
  p_input jsonb,
  p_approval_required boolean default false,
  p_requested_approver uuid default null,
  p_approval_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_definition public.automation_definitions%rowtype;
  v_execution public.automation_executions%rowtype;
  v_requires_approval boolean;
begin
  select * into v_definition
  from public.automation_definitions
  where automation_id = p_automation_id
    and version = p_automation_version;

  if not found or v_definition.is_enabled is not true then
    raise exception 'Automation definition is not enabled' using errcode = '55000';
  end if;

  if v_definition.trigger_type <> p_trigger_type then
    raise exception 'Automation trigger does not match its definition' using errcode = '22023';
  end if;

  v_requires_approval :=
    v_definition.approval_policy = 'REQUIRED'
    or coalesce(p_approval_required, false);

  insert into public.automation_executions (
    client_id, automation_id, automation_version, idempotency_key,
    correlation_id, trigger_type, requested_by, status, approval_required,
    attempt, max_attempts, retry_policy, input
  )
  values (
    p_client_id, p_automation_id, p_automation_version, p_idempotency_key,
    p_correlation_id, p_trigger_type, p_requested_by,
    case when v_requires_approval then 'waiting_approval' else 'queued' end,
    v_requires_approval,
    0,
    (v_definition.retry_policy ->> 'maxAttempts')::integer,
    v_definition.retry_policy,
    coalesce(p_input, '{}'::jsonb)
  )
  on conflict (client_id, automation_id, idempotency_key) do nothing
  returning * into v_execution;

  if not found then
    select * into v_execution
    from public.automation_executions
    where client_id = p_client_id
      and automation_id = p_automation_id
      and idempotency_key = p_idempotency_key;
    return jsonb_build_object('record', to_jsonb(v_execution), 'created', false);
  end if;

  if v_requires_approval then
    insert into public.automation_approvals (
      execution_id, client_id, requested_approver, reason
    )
    values (
      v_execution.id,
      p_client_id,
      p_requested_approver,
      coalesce(nullif(btrim(p_approval_reason), ''), 'Approval required before execution')
    );
  end if;

  return jsonb_build_object('record', to_jsonb(v_execution), 'created', true);
end;
$function$;
revoke all on function public.create_automation_execution(
  uuid, text, integer, text, uuid, text, uuid, jsonb, boolean, uuid, text
) from public, anon, authenticated;
grant execute on function public.create_automation_execution(
  uuid, text, integer, text, uuid, text, uuid, jsonb, boolean, uuid, text
) to service_role;

create or replace function public.claim_automation_outbox(p_limit integer default 25)
returns setof public.automation_outbox
language sql
security invoker
set search_path = ''
as $function$
  with candidates as (
    select o.id
    from public.automation_outbox o
    where (o.status in ('pending','retry') and o.available_at <= now())
       or (o.status = 'processing' and o.locked_at < now() - interval '5 minutes')
    order by o.available_at, o.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_outbox o
  set status = 'processing', attempts = o.attempts + 1, locked_at = now()
  from candidates c
  where o.id = c.id
  returning o.*;
$function$;
revoke all on function public.claim_automation_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_automation_outbox(integer) to service_role;

create or replace function public.claim_automation_executions(p_limit integer default 25)
returns setof public.automation_executions
language sql
security invoker
set search_path = ''
as $function$
  with candidates as (
    select e.id
    from public.automation_executions e
    where (
      e.status in ('queued','retry_scheduled')
      and (e.next_attempt_at is null or e.next_attempt_at <= now())
    ) or (
      e.status = 'running'
      and e.locked_at < now() - interval '5 minutes'
    )
    order by coalesce(e.next_attempt_at, e.created_at), e.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_executions e
  set status = case when e.status = 'running' then 'retry_scheduled' else e.status end,
      locked_at = now(), updated_at = now()
  from candidates c
  where e.id = c.id
  returning e.*;
$function$;
revoke all on function public.claim_automation_executions(integer) from public, anon, authenticated;
grant execute on function public.claim_automation_executions(integer) to service_role;

insert into public.platform_permissions(permission_key,resource,action,description,is_sensitive)
values
  ('clients.read','clients','read','View client organisations and assigned workspaces.',false),
  ('clients.manage','clients','manage','Create and manage client organisations, assignments and service contracts.',true)
on conflict (permission_key) do nothing;

insert into public.platform_role_permissions(role,permission_key)
values
  ('owner','clients.read'),
  ('admin','clients.read'),
  ('support','clients.read'),
  ('owner','clients.manage')
on conflict do nothing;

-- Service catalogue entries are deliberately planned, never enabled by this migration.
insert into public.service_catalog(service_key, display_name, description, availability, requires_approval)
values
  ('workforce','Workforce services','Contracted workforce administration and operational support.','planned',true),
  ('payroll','Payroll services','Contracted payroll preparation, review and processing support.','planned',true),
  ('academy','Academy services','Contracted training, learning and development services.','planned',true),
  ('compliance','Compliance services','Contracted compliance monitoring and documentation services.','planned',true),
  ('offshore','Offshore services','Contracted offshore workforce and operational support.','planned',true),
  ('cv_builder','CV services','Professional CV preparation and document services.','planned',true),
  ('integrations','Integration services','Contracted integration and data exchange services.','planned',true)
on conflict (service_key) do nothing;

insert into public.platform_operation_controls
  (operation_key, display_name, description, operational_state, is_critical, implementation_state)
values
  ('payroll','Payroll','Payroll service operations remain unavailable until the full workflow is implemented and verified.','disabled',true,'in_development'),
  ('cv_builder','CV Builder','CV service operations remain unavailable until the full workflow is implemented and verified.','disabled',false,'in_development'),
  ('integrations','External integrations','External integrations remain unavailable until provider-specific connectors are implemented and verified.','disabled',true,'in_development'),
  ('client_portal','Client portal','Client portal access remains unavailable until client identity and portal workflows are implemented and verified.','disabled',true,'in_development'),
  ('automation_engine','Automation engine','Automation execution remains unavailable until the durable worker runtime and monitoring are implemented and verified.','disabled',true,'in_development')
on conflict (operation_key) do nothing;

-- No client, contract, request or automation rows are seeded with fictional data.
