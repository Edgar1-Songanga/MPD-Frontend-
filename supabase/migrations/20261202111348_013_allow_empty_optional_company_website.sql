create or replace function public.platform_company_update(
  p_actor_user_id uuid,
  p_legal_name text,
  p_display_name text,
  p_legal_form text,
  p_jurisdiction text,
  p_base_currency text,
  p_timezone text,
  p_website_url text,
  p_correlation_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_record public.platform_company%rowtype;
  normalized_website text;
begin
  if not exists (
    select 1
    from public.platform_admins pa
    join public.platform_role_permissions rp on rp.role = pa.role
    where pa.user_id = p_actor_user_id
      and pa.status = 'active'
      and rp.permission_key = 'platform.company.update'
  ) then
    raise exception 'Actor is not allowed to update company configuration'
      using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_legal_name, '')), '') is null
     or length(trim(p_legal_name)) > 200 then
    raise exception 'A valid legal name is required';
  end if;

  if nullif(trim(coalesce(p_display_name, '')), '') is null
     or length(trim(p_display_name)) > 120 then
    raise exception 'A valid display name is required';
  end if;

  if p_legal_form is not null and length(trim(p_legal_form)) > 120 then
    raise exception 'Legal form is too long';
  end if;

  if p_jurisdiction !~ '^[A-Z]{2}$' then
    raise exception 'Jurisdiction must be a two-letter uppercase country code';
  end if;

  if p_base_currency !~ '^[A-Z]{3}$' then
    raise exception 'Base currency must be a three-letter uppercase code';
  end if;

  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone';
  end if;

  normalized_website := nullif(trim(coalesce(p_website_url, '')), '');
  if normalized_website is not null
     and (length(normalized_website) > 500 or normalized_website !~* '^https://[^[:space:]]+$') then
    raise exception 'Website URL must be a valid HTTPS URL';
  end if;

  select * into previous_record
  from public.platform_company
  where id = '00000000-0000-4000-8000-000000000001'::uuid
  for update;

  if not found then
    raise exception 'Platform company record is missing';
  end if;

  update public.platform_company
  set legal_name = trim(p_legal_name),
      display_name = trim(p_display_name),
      legal_form = nullif(trim(coalesce(p_legal_form, '')), ''),
      jurisdiction = p_jurisdiction,
      base_currency = p_base_currency,
      timezone = p_timezone,
      website_url = normalized_website
  where id = previous_record.id;

  insert into public.platform_audit_logs(
    actor_user_id, action, resource_type, resource_id,
    outcome, metadata, correlation_id
  )
  values (
    p_actor_user_id, 'platform.company.updated', 'platform_company',
    previous_record.id::text, 'success',
    jsonb_build_object(
      'previous', jsonb_build_object(
        'legal_name', previous_record.legal_name,
        'display_name', previous_record.display_name,
        'legal_form', previous_record.legal_form,
        'jurisdiction', previous_record.jurisdiction,
        'base_currency', previous_record.base_currency,
        'timezone', previous_record.timezone,
        'website_url', previous_record.website_url
      ),
      'new', jsonb_build_object(
        'legal_name', trim(p_legal_name),
        'display_name', trim(p_display_name),
        'legal_form', nullif(trim(coalesce(p_legal_form, '')), ''),
        'jurisdiction', p_jurisdiction,
        'base_currency', p_base_currency,
        'timezone', p_timezone,
        'website_url', normalized_website
      )
    ),
    p_correlation_id
  );
end;
$$;

revoke all on function public.platform_company_update(uuid, text, text, text, text, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.platform_company_update(uuid, text, text, text, text, text, text, text, uuid)
  to service_role;
