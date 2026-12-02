revoke all on public.platform_admins from anon, authenticated;
revoke all on public.platform_audit_logs from anon, authenticated;
revoke all on public.platform_company from anon, authenticated;
revoke all on public.platform_permissions from anon, authenticated;
revoke all on public.platform_role_permissions from anon, authenticated;
revoke all on public.platform_products from anon, authenticated;

grant select, insert, delete on public.platform_admins to authenticated;
grant update (role, status) on public.platform_admins to authenticated;
grant select on public.platform_audit_logs to authenticated;
grant select on public.platform_company to authenticated;
grant update (legal_name, display_name, legal_form, jurisdiction, base_currency, timezone, website_url, company_status)
  on public.platform_company to authenticated;
grant select on public.platform_permissions to authenticated;
grant select on public.platform_role_permissions to authenticated;
grant select on public.platform_products to authenticated;

create index if not exists platform_admins_created_by_idx
  on public.platform_admins(created_by);
