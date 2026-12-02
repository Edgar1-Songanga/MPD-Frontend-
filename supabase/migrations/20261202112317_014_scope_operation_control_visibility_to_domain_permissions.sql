drop policy if exists platform_operation_controls_read_with_permission
on public.platform_operation_controls;

create policy platform_operation_controls_read_with_permission
on public.platform_operation_controls
for select
to authenticated
using (
  private.has_platform_permission('platform.operations.read')
  or case operation_key
    when 'administrator_management' then
      private.has_platform_permission('platform.admins.read')
      or private.has_platform_permission('platform.admins.create')
      or private.has_platform_permission('platform.admins.update')
      or private.has_platform_permission('platform.admins.delete')
    when 'identity_access' then
      private.has_platform_permission('platform.permissions.read')
      or private.has_platform_permission('platform.permissions.manage')
    when 'audit_logging' then
      private.has_platform_permission('platform.audit.read')
    when 'company_configuration' then
      private.has_platform_permission('platform.company.read')
      or private.has_platform_permission('platform.company.update')
    when 'platform_operations' then
      private.has_platform_permission('platform.operations.read')
      or private.has_platform_permission('platform.operations.manage')
    else
      private.has_platform_permission(operation_key || '.read')
      or private.has_platform_permission(operation_key || '.manage')
  end
);
