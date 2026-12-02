import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

export async function GET() {
  try {
    await requirePlatformPermission('platform.company.read')
    await assertPlatformOperation('company_configuration', 'read')

    const supabase = await createClient()
    const { data, error } = await supabase
      .from('platform_company')
      .select('id, legal_name, display_name, legal_form, jurisdiction, base_currency, timezone, website_url, company_status, created_at, updated_at')
      .single()

    if (error || !data) throw new Error('Unable to load company configuration')
    return NextResponse.json({ company: data })
  } catch (error) {
    return platformApiError(error)
  }
}

export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('platform.company.update')
    await assertPlatformOperation('company_configuration', 'write')
    const body = await request.json().catch(() => null)

    const legalName = typeof body?.legalName === 'string' ? body.legalName.trim() : ''
    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : ''
    const legalForm = typeof body?.legalForm === 'string' ? body.legalForm.trim() : ''
    const jurisdiction = typeof body?.jurisdiction === 'string' ? body.jurisdiction.trim().toUpperCase() : ''
    const baseCurrency = typeof body?.baseCurrency === 'string' ? body.baseCurrency.trim().toUpperCase() : ''
    const timezone = typeof body?.timezone === 'string' ? body.timezone.trim() : ''
    const websiteUrl = typeof body?.websiteUrl === 'string' ? body.websiteUrl.trim() : ''

    if (
      !legalName || legalName.length > 200 ||
      !displayName || displayName.length > 120 ||
      legalForm.length > 120 ||
      !/^[A-Z]{2}$/.test(jurisdiction) ||
      !/^[A-Z]{3}$/.test(baseCurrency) ||
      !timezone || timezone.length > 100 ||
      websiteUrl.length > 500
    ) {
      return NextResponse.json({ error: 'Company configuration contains invalid fields' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const { error } = await service.rpc('platform_company_update', {
      p_actor_user_id: actor.user.id,
      p_legal_name: legalName,
      p_display_name: displayName,
      p_legal_form: legalForm,
      p_jurisdiction: jurisdiction,
      p_base_currency: baseCurrency,
      p_timezone: timezone,
      p_website_url: websiteUrl,
      p_correlation_id: correlationId,
    })

    if (error) throw new Error('The company configuration update was rejected')
    return NextResponse.json({ updated: true, correlationId })
  } catch (error) {
    return platformApiError(error)
  }
}
