-- Internal AI assistant integration is prepared but remains disabled until
-- the shared AI Core space, issuer allowlist and data-processing controls are verified.

insert into public.platform_permissions
  (permission_key, resource, action, description, is_sensitive)
values
  ('ai.use','ai','use','Use the internal AI assistant within an authorised client workspace.',true)
on conflict (permission_key) do update
set resource = excluded.resource,
    action = excluded.action,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive;

insert into public.platform_role_permissions(role, permission_key)
values ('owner','ai.use')
on conflict do nothing;

insert into public.platform_operation_controls
  (operation_key, display_name, description, operational_state, is_critical, implementation_state)
values
  ('ai_assistant','Assistente interno de IA','AI Core integration remains disabled until the Magestade product space, signed issuer, provider policy and client data controls are verified.','disabled',true,'in_development')
on conflict (operation_key) do update
set display_name = excluded.display_name,
    description = excluded.description;
