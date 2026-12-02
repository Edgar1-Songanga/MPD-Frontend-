-- Client tenancy, contracted services and durable automation foundation.
-- This migration is staged in GitHub only. It is not applied to the live database.

create table public.client_organizations (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check (length(btrim(legal_name)) between 2 and 200),
  display_name text not null check (length(btrim(display_name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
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
  request_type text not null check (request_type ~ '^[a-z][a-z0-9_.-]{1,79}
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

create table public.automation_definitions (
  automation_id text not null check (automation_id ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  version integer not null check (version > 0),
  module text not null check (module ~ '^[a-z][a-z0-9_]{1,59}$'),
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  approval_policy text not null default 'REQUIRED'
    check (approval_policy in ('NONE','REQUIRED','CONDITIONAL')),
  retry_policy jsonb not null
    check (
      jsonb_typeof(retry_policy) = 'object'
      and (retry_policy ? 'maxAttempts')
      and (retry_policy ? 'initialDelayMs')
      and (retry_policy ? 'maxDelayMs')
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
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (execution_id),
  check (
    (decision = 'pending' and decided_at is null)
    or (decision <> 'pending' and decided_at is not null)
  )
);

create index automation_approvals_client_decision_idx
  on public.automation_approvals(client_id, decision, created_at desc);

create table public.client_audit_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action ~ '^[a-z][a-z0-9_.-]{2,119}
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;
alter table public.client_audit_logs enable row level security;
alter table public.client_deliverables enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_audit_logs_read_scoped
on public.client_audit_logs for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy client_deliverables_read_scoped
on public.client_deliverables for select to authenticated
using (
  status = 'available'
  and (
    private.is_active_client_member(client_id)
    or private.has_platform_permission('clients.read')
  )
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and exists (
        select 1 from public.service_catalog catalog
        where catalog.service_key = cs.service_key
          and catalog.availability = 'available'
      )
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests, public.client_audit_logs,
  public.client_deliverables to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
alter table public.automation_definitions enable row level security;
alter table public.automation_executions enable row level security;
alter table public.automation_execution_attempts enable row level security;
alter table public.automation_approvals enable row level security;
alter table public.automation_outbox enable row level security;

revoke all on public.automation_definitions, public.automation_executions,
  public.automation_execution_attempts, public.automation_approvals,
  public.automation_outbox from anon, authenticated;\nrevoke all on public.client_audit_logs, public.client_deliverables from anon;\ngrant all on public.client_audit_logs, public.client_deliverables to service_role;

grant all on public.automation_definitions, public.automation_executions,
  public.automation_execution_attempts, public.automation_approvals,
  public.automation_outbox to service_role;

-- Atomic outbox claiming with SKIP LOCKED supports multiple concurrent workers.
grant usage on schema private to service_role;

create or replace function private.claim_automation_outbox(p_limit integer default 25)
returns setof public.automation_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select o.id
    from public.automation_outbox o
    where (
      o.status in ('pending','retry') and o.available_at <= now()
    ) or (
      o.status = 'processing' and o.locked_at < now() - interval '5 minutes'
    )
    order by o.available_at, o.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_outbox o
  set status = 'processing',
      attempts = o.attempts + 1,
      locked_at = now()
  from candidates c
  where o.id = c.id
  returning o.*;
end;
$$;

revoke all on function private.claim_automation_outbox(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_outbox(integer) to service_role;

-- Lease queued executions atomically so concurrent workers cannot run the same
-- execution at the same time. Expired leases are eligible for recovery.
create or replace function private.claim_automation_executions(p_limit integer default 25)
returns setof public.automation_executions
language plpgsql
security definer
set search_path = ''
as $
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select e.id
    from public.automation_executions e
    where e.status in ('queued','retry_scheduled')
      and (e.next_attempt_at is null or e.next_attempt_at <= now())
      and (e.locked_at is null or e.locked_at < now() - interval '5 minutes')
    order by coalesce(e.next_attempt_at, e.created_at), e.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_executions e
  set locked_at = now(), updated_at = now()
  from candidates c
  where e.id = c.id
  returning e.*;
end;
$;

revoke all on function private.claim_automation_executions(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_executions(integer) to service_role;

-- No client, contract, request or automation records are seeded with fictional data.
),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  title text not null check (length(btrim(title)) between 3 and 180),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'submitted'
    check (status in ('submitted','triaged','in_progress','waiting_client','awaiting_approval','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index client_service_requests_client_created_idx
  on public.client_service_requests(client_id, created_at desc);
create index client_service_requests_status_created_idx
  on public.client_service_requests(status, created_at);

create table public.automation_definitions (
  automation_id text not null check (automation_id ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  version integer not null check (version > 0),
  module text not null check (module ~ '^[a-z][a-z0-9_]{1,59}$'),
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  approval_policy text not null default 'REQUIRED'
    check (approval_policy in ('NONE','REQUIRED','CONDITIONAL')),
  retry_policy jsonb not null
    check (
      jsonb_typeof(retry_policy) = 'object'
      and (retry_policy ? 'maxAttempts')
      and (retry_policy ? 'initialDelayMs')
      and (retry_policy ? 'maxDelayMs')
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
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (decision = 'pending' and decided_at is null)
    or (decision <> 'pending' and decided_at is not null)
  )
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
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

-- No client, contract, request or automation records are seeded with fictional data.
),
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
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[a-f0-9]{64}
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and exists (
        select 1 from public.service_catalog catalog
        where catalog.service_key = cs.service_key
          and catalog.availability = 'available'
      )
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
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

-- Atomic outbox claiming with SKIP LOCKED supports multiple concurrent workers.
grant usage on schema private to service_role;

create or replace function private.claim_automation_outbox(p_limit integer default 25)
returns setof public.automation_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select o.id
    from public.automation_outbox o
    where (
      o.status in ('pending','retry') and o.available_at <= now()
    ) or (
      o.status = 'processing' and o.locked_at < now() - interval '5 minutes'
    )
    order by o.available_at, o.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_outbox o
  set status = 'processing',
      attempts = o.attempts + 1,
      locked_at = now()
  from candidates c
  where o.id = c.id
  returning o.*;
end;
$$;

revoke all on function private.claim_automation_outbox(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_outbox(integer) to service_role;

-- Lease queued executions atomically so concurrent workers cannot run the same
-- execution at the same time. Expired leases are eligible for recovery.
create or replace function private.claim_automation_executions(p_limit integer default 25)
returns setof public.automation_executions
language plpgsql
security definer
set search_path = ''
as $
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select e.id
    from public.automation_executions e
    where e.status in ('queued','retry_scheduled')
      and (e.next_attempt_at is null or e.next_attempt_at <= now())
      and (e.locked_at is null or e.locked_at < now() - interval '5 minutes')
    order by coalesce(e.next_attempt_at, e.created_at), e.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_executions e
  set locked_at = now(), updated_at = now()
  from candidates c
  where e.id = c.id
  returning e.*;
end;
$;

revoke all on function private.claim_automation_executions(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_executions(integer) to service_role;

-- No client, contract, request or automation records are seeded with fictional data.
),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  title text not null check (length(btrim(title)) between 3 and 180),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'submitted'
    check (status in ('submitted','triaged','in_progress','waiting_client','awaiting_approval','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index client_service_requests_client_created_idx
  on public.client_service_requests(client_id, created_at desc);
create index client_service_requests_status_created_idx
  on public.client_service_requests(status, created_at);

create table public.automation_definitions (
  automation_id text not null check (automation_id ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  version integer not null check (version > 0),
  module text not null check (module ~ '^[a-z][a-z0-9_]{1,59}$'),
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  approval_policy text not null default 'REQUIRED'
    check (approval_policy in ('NONE','REQUIRED','CONDITIONAL')),
  retry_policy jsonb not null
    check (
      jsonb_typeof(retry_policy) = 'object'
      and (retry_policy ? 'maxAttempts')
      and (retry_policy ? 'initialDelayMs')
      and (retry_policy ? 'maxDelayMs')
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
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (decision = 'pending' and decided_at is null)
    or (decision <> 'pending' and decided_at is not null)
  )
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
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

-- No client, contract, request or automation records are seeded with fictional data.
),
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and exists (
        select 1 from public.service_catalog catalog
        where catalog.service_key = cs.service_key
          and catalog.availability = 'available'
      )
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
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

-- Atomic outbox claiming with SKIP LOCKED supports multiple concurrent workers.
grant usage on schema private to service_role;

create or replace function private.claim_automation_outbox(p_limit integer default 25)
returns setof public.automation_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select o.id
    from public.automation_outbox o
    where (
      o.status in ('pending','retry') and o.available_at <= now()
    ) or (
      o.status = 'processing' and o.locked_at < now() - interval '5 minutes'
    )
    order by o.available_at, o.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_outbox o
  set status = 'processing',
      attempts = o.attempts + 1,
      locked_at = now()
  from candidates c
  where o.id = c.id
  returning o.*;
end;
$$;

revoke all on function private.claim_automation_outbox(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_outbox(integer) to service_role;

-- Lease queued executions atomically so concurrent workers cannot run the same
-- execution at the same time. Expired leases are eligible for recovery.
create or replace function private.claim_automation_executions(p_limit integer default 25)
returns setof public.automation_executions
language plpgsql
security definer
set search_path = ''
as $
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select e.id
    from public.automation_executions e
    where e.status in ('queued','retry_scheduled')
      and (e.next_attempt_at is null or e.next_attempt_at <= now())
      and (e.locked_at is null or e.locked_at < now() - interval '5 minutes')
    order by coalesce(e.next_attempt_at, e.created_at), e.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.automation_executions e
  set locked_at = now(), updated_at = now()
  from candidates c
  where e.id = c.id
  returning e.*;
end;
$;

revoke all on function private.claim_automation_executions(integer) from public, anon, authenticated;
grant execute on function private.claim_automation_executions(integer) to service_role;

-- No client, contract, request or automation records are seeded with fictional data.
),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  title text not null check (length(btrim(title)) between 3 and 180),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'submitted'
    check (status in ('submitted','triaged','in_progress','waiting_client','awaiting_approval','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index client_service_requests_client_created_idx
  on public.client_service_requests(client_id, created_at desc);
create index client_service_requests_status_created_idx
  on public.client_service_requests(status, created_at);

create table public.automation_definitions (
  automation_id text not null check (automation_id ~ '^[a-z][a-z0-9_.-]{2,119}$'),
  version integer not null check (version > 0),
  module text not null check (module ~ '^[a-z][a-z0-9_]{1,59}$'),
  trigger_type text not null check (trigger_type in ('EVENT','SCHEDULE','MANUAL','WEBHOOK')),
  approval_policy text not null default 'REQUIRED'
    check (approval_policy in ('NONE','REQUIRED','CONDITIONAL')),
  retry_policy jsonb not null
    check (
      jsonb_typeof(retry_policy) = 'object'
      and (retry_policy ? 'maxAttempts')
      and (retry_policy ? 'initialDelayMs')
      and (retry_policy ? 'maxDelayMs')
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
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (decision = 'pending' and decided_at is null)
    or (decision <> 'pending' and decided_at is not null)
  )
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

-- Updated timestamps are maintained consistently for mutable records.
create trigger client_organizations_set_updated_at
before update on public.client_organizations
for each row execute function public.set_updated_at();
create trigger client_memberships_set_updated_at
before update on public.client_memberships
for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at
before update on public.service_catalog
for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at
before update on public.service_contracts
for each row execute function public.set_updated_at();
create trigger contract_services_set_updated_at
before update on public.contract_services
for each row execute function public.set_updated_at();
create trigger client_service_requests_set_updated_at
before update on public.client_service_requests
for each row execute function public.set_updated_at();
create trigger automation_definitions_set_updated_at
before update on public.automation_definitions
for each row execute function public.set_updated_at();
create trigger automation_executions_set_updated_at
before update on public.automation_executions
for each row execute function public.set_updated_at();

-- Tenant membership helper. SECURITY DEFINER avoids recursive RLS evaluation.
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

-- Register permission keys and grant the full set only to the existing owner role.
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
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
select 'owner', permission_key
from public.platform_permissions
where permission_key in (
  'clients.read','clients.manage','contracts.read','contracts.manage',
  'service_requests.read','service_requests.manage','automation.read','automation.manage'
)
on conflict do nothing;

-- Client users can see only their own organisation and membership records.
alter table public.client_organizations enable row level security;
alter table public.client_memberships enable row level security;
alter table public.service_catalog enable row level security;
alter table public.service_contracts enable row level security;
alter table public.contract_services enable row level security;
alter table public.client_service_requests enable row level security;

create policy client_organizations_read_scoped
on public.client_organizations for select to authenticated
using (
  private.is_active_client_member(id)
  or private.has_platform_permission('clients.read')
);

create policy client_memberships_read_scoped
on public.client_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or private.is_active_client_member(client_id)
  or private.has_platform_permission('clients.read')
);

create policy service_catalog_read_authenticated
on public.service_catalog for select to authenticated
using (true);

create policy service_contracts_read_scoped
on public.service_contracts for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('contracts.read')
);

create policy contract_services_read_scoped
on public.contract_services for select to authenticated
using (
  exists (
    select 1 from public.service_contracts sc
    where sc.id = contract_id
      and (
        private.is_active_client_member(sc.client_id)
        or private.has_platform_permission('contracts.read')
      )
  )
);

create policy client_service_requests_read_scoped
on public.client_service_requests for select to authenticated
using (
  private.is_active_client_member(client_id)
  or private.has_platform_permission('service_requests.read')
);

create policy client_service_requests_create_scoped
on public.client_service_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_active_client_member(client_id)
  and exists (
    select 1
    from public.contract_services cs
    join public.service_contracts sc on sc.id = cs.contract_id
    join public.client_organizations co on co.id = sc.client_id
    where cs.id = contract_service_id
      and sc.client_id = client_service_requests.client_id
      and cs.status = 'active'
      and sc.status = 'active'
      and co.status = 'active'
  )
);

grant select on public.client_organizations, public.client_memberships,
  public.service_catalog, public.service_contracts, public.contract_services,
  public.client_service_requests to authenticated;
grant insert on public.client_service_requests to authenticated;

-- Workflow internals are service-role only; clients see status through a future
-- scoped API, never raw automation payloads or internal execution metadata.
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

-- No client, contract, request or automation records are seeded with fictional data.
