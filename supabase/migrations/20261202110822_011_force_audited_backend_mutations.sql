revoke insert, delete on public.platform_admins from authenticated;
revoke update (role, status) on public.platform_admins from authenticated;
revoke update (legal_name, display_name, legal_form, jurisdiction, base_currency, timezone, website_url, company_status)
  on public.platform_company from authenticated;
