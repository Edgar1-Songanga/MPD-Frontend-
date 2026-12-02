-- Versioned, idempotent in-app event notifications across managed service domains.
-- These handlers notify recipients; they do not perform legal, financial or external actions.

alter table public.client_notifications
  drop constraint client_notifications_notification_type_check;

alter table public.client_notifications
  add constraint client_notifications_notification_type_check
  check (notification_type in (
    'client_request_received',
    'client_request_acknowledged',
    'client_domain_event'
  ));

insert into public.automation_definitions (
  automation_id, version, module, trigger_type, approval_policy,
  retry_policy, definition, is_enabled
)
select
  'client-domain.notify.' || event.module || '.' || event.event_suffix,
  1,
  event.module,
  'EVENT',
  'NONE',
  jsonb_build_object('maxAttempts', 5, 'initialDelayMs', 1000, 'maxDelayMs', 60000),
  jsonb_build_object(
    'eventType', event.event_type,
    'aggregateType', event.aggregate_type,
    'idempotent', true,
    'description', 'Create recipient-scoped in-app notifications for meaningful client domain changes.'
  ),
  true
from (values
  ('workforce','employee','employee.created','workforce.employee.created'),
  ('workforce','employee','employee.updated','workforce.employee.updated'),
  ('workforce','attendance','attendance.created','workforce.attendance.created'),
  ('workforce','attendance','attendance.updated','workforce.attendance.updated'),
  ('payroll','payroll_period','period.created','payroll.period.created'),
  ('payroll','payroll_period','period.updated','payroll.period.updated'),
  ('payroll','payroll_item','item.created','payroll.item.created'),
  ('payroll','payroll_item','item.updated','payroll.item.updated'),
  ('academy','training_program','program.created','academy.program.created'),
  ('academy','training_program','program.updated','academy.program.updated'),
  ('academy','training_enrollment','enrollment.created','academy.enrollment.created'),
  ('academy','training_enrollment','enrollment.updated','academy.enrollment.updated'),
  ('compliance','compliance_obligation','obligation.created','compliance.obligation.created'),
  ('compliance','compliance_obligation','obligation.updated','compliance.obligation.updated'),
  ('compliance','compliance_evidence','evidence.created','compliance.evidence.created'),
  ('compliance','compliance_evidence','evidence.updated','compliance.evidence.updated'),
  ('offshore','offshore_assignment','assignment.created','offshore.assignment.created'),
  ('offshore','offshore_assignment','assignment.updated','offshore.assignment.updated'),
  ('offshore','offshore_rotation','rotation.created','offshore.rotation.created'),
  ('offshore','offshore_rotation','rotation.updated','offshore.rotation.updated'),
  ('cv_builder','cv_profile','profile.created','cv_builder.profile.created'),
  ('cv_builder','cv_profile','profile.updated','cv_builder.profile.updated'),
  ('integrations','integration_connection','connection.created','integrations.connection.created'),
  ('integrations','integration_connection','connection.updated','integrations.connection.updated'),
  ('integrations','integration_run','run.created','integrations.run.created'),
  ('integrations','integration_run','run.updated','integrations.run.updated')
) as event(module,aggregate_type,event_suffix,event_type)
on conflict (automation_id, version) do update
set module = excluded.module,
    trigger_type = excluded.trigger_type,
    approval_policy = excluded.approval_policy,
    retry_policy = excluded.retry_policy,
    definition = excluded.definition,
    is_enabled = excluded.is_enabled;
