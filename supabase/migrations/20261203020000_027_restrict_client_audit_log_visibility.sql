-- Restrict tenant audit trails to client leadership and assigned Magestade operators.
-- Ordinary client viewers may read operational records, but not the tenant's audit history.

drop policy if exists client_audit_logs_read_scoped on public.client_audit_logs;

create policy client_audit_logs_read_scoped
on public.client_audit_logs
for select
to authenticated
using (
  private.has_client_role(client_id, array['owner','admin','approver'])
  or private.has_client_operator_access(client_id, 'read')
  or private.has_platform_permission('clients.read')
);

comment on policy client_audit_logs_read_scoped on public.client_audit_logs is
  'Tenant audit history is limited to client owners, admins, approvers, assigned platform operators and platform users with clients.read.';
