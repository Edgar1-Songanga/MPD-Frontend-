-- Durable in-app notifications and first safe automation handlers.
-- The execution worker remains gated by the automation_engine operation control.

create table public.client_notifications (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_organizations(id) on delete restrict,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  automation_execution_id uuid not null references public.automation_executions(id) on delete restrict,
  notification_type text not null
    check (notification_type in ('client_request_received','client_request_acknowledged','client_domain_event')),
  title text not null check (length(btrim(title)) between 2 and 160),
  body text not null check (length(btrim(body)) between 2 and 500),
  resource_type text not null,
  resource_id text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (automation_execution_id, recipient_user_id)
);
create index client_notifications_recipient_created_idx
  on public.client_notifications(recipient_user_id, created_at desc);
create index client_notifications_client_created_idx
  on public.client_notifications(client_id, created_at desc);

alter table public.client_notifications enable row level security;
create policy client_notifications_read_recipient
on public.client_notifications for select to authenticated
using (recipient_user_id = (select auth.uid()));
create policy client_notifications_mark_read_recipient
on public.client_notifications for update to authenticated
using (recipient_user_id = (select auth.uid()))
with check (recipient_user_id = (select auth.uid()));
grant select on public.client_notifications to authenticated;
revoke update on public.client_notifications from authenticated;
grant update (read_at) on public.client_notifications to authenticated;
grant all on public.client_notifications to service_role;

-- These automations create durable in-app notices only. They do not send email,
-- execute payroll, modify employee records or call external providers.
insert into public.automation_definitions (
  automation_id, version, module, trigger_type, approval_policy,
  retry_policy, definition, is_enabled
)
select
  'client-request.notify.' || service_key,
  1,
  service_key,
  'EVENT',
  'NONE',
  jsonb_build_object('maxAttempts', 5, 'initialDelayMs', 1000, 'maxDelayMs', 60000),
  jsonb_build_object(
    'eventType', service_key || '.request.submitted',
    'idempotent', true,
    'description', 'Create in-app notifications for the requester and assigned operators.'
  ),
  true
from public.service_catalog
where service_key in ('workforce','payroll','academy','compliance','offshore','cv_builder','integrations')
on conflict (automation_id, version) do update
set module = excluded.module,
    trigger_type = excluded.trigger_type,
    approval_policy = excluded.approval_policy,
    retry_policy = excluded.retry_policy,
    definition = excluded.definition,
    is_enabled = excluded.is_enabled;
