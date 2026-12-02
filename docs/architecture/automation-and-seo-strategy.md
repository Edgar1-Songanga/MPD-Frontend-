# Automation and search visibility architecture

## Product operating model

The platform serves contracted client organisations. Client users access a restricted client workspace to submit information, follow service requests, review deliverables and complete approvals. Magestade operates the contracted services. Internal operators and client users are separate identity populations with separate permissions.

Every client-owned operational record must be tenant-scoped. The institutional Magestade company record is not a client tenant. Client memberships are separate from internal operator assignments. Internal non-owner operators receive only the client scope explicitly assigned to them; client users receive access only through their active membership. Cross-tenant access is denied by default.

## Automation principles

Automation is a platform capability shared by every service domain, not a collection of unrelated scripts.

Required capabilities:
- Versioned automation definitions and explicit triggers (domain event, schedule, manual request and authenticated webhook).
- Durable execution records and a transactional outbox for events created alongside business writes.
- At-least-once delivery with idempotent handlers; exactly-once execution is not assumed.
- Tenant-scoped idempotency keys, correlation IDs and immutable execution history.
- Bounded retries with exponential backoff, dead-letter handling and safe replay.
- Human approval gates for legal, financial, employment and other high-impact decisions.
- Least-privilege service identities, secret isolation, signed webhook verification and rate limits.
- Operational visibility for queue depth, execution latency, failure rates, retries and stuck workflows.
- Data minimisation, retention policies and auditable access to client information.

The core package now provides versioned automation contracts, validation, tenant-scoped idempotency, atomic approval-gate repository contracts, handler orchestration, attempt recording contracts and bounded retry decisions. A database migration has been staged and syntax-tested inside a transaction that was rolled back. It defines client tenancy, internal operator assignments, contracts, service requests, client audit logs, deliverables, workflow definitions, executions, approvals, attempts, an outbox and leased worker claims. The migration is not applied to the live database. A concrete Supabase repository adapter, authenticated worker endpoint, scheduler/trigger, approval decision API, client request API and cross-tenant RLS tests remain required before this can be called a durable production runtime.

## Implementation sequence

1. Establish client tenancy, memberships, service contracts and server-side tenant authorization.
2. Add database-backed workflow definitions, execution records, approval records and an outbox with RLS and uniqueness constraints.
3. Add a worker/queue adapter with bounded concurrency, retries, dead-letter handling and idempotent processing.
4. Add a workflow orchestration service and operational monitoring.
5. Integrate each service domain through explicit workflow handlers and contract tests.
6. Add client-facing status, approval and notification experiences.
7. Introduce AI-assisted classification, extraction and recommendations only behind permission checks, confidence thresholds, human review and audit trails. AI must not autonomously make high-impact employment, payroll, compliance or legal decisions.\n\nThe staged service catalogue registers Workforce, Payroll, Academy, Compliance, Offshore, CV and Integration services as planned. Corresponding operation controls, the client portal and the automation engine are staged disabled/in-development. No service is marked available by this migration.

## Search engine optimisation

SEO applies to public, indexable pages, not authenticated client or operator workspaces.

### Foundation before the landing page
- Define one canonical production origin and HTTPS policy.
- Keep private routes, APIs, authentication pages and client workspaces out of search indexes.
- Establish metadata conventions, canonical URL rules and social sharing metadata.
- Ensure public pages are server-rendered or statically rendered where appropriate.
- Maintain accessible semantic HTML, descriptive headings, image alternative text and fast page delivery.\n- Authentication and authenticated dashboard route groups now emit noindex metadata; robots.txt disallows crawling private API, authentication, platform and workspace paths.
- Avoid exposing client names, documents, identifiers or private operational data in metadata, URLs, structured data or sitemaps.

### When public pages are created
- Add an XML sitemap containing only canonical public URLs once the public landing page and canonical production domain exist. robots.txt is already present for private-route crawl restrictions.
- Add page-specific title and description metadata, canonical links and Open Graph metadata.
- Add validated structured data only where the page content genuinely supports it.
- Connect Search Console and analytics after domain ownership is verified.
- Research search intent and keywords for the actual services and target markets; create useful, original pages rather than keyword-stuffed content.
- Monitor indexing, Core Web Vitals, crawl errors, conversions and qualified enquiries.

## Integration boundaries

External products and providers must connect through versioned APIs or event contracts, scoped credentials, explicit consent and auditable integration records. Do not merge their databases or treat an adapter stub as a live integration. Each connector needs provider-specific authentication, timeout handling, retries, idempotency, reconciliation and contract tests.

## Release gates

A capability is not production-ready merely because its UI or interface exists. Release requires automated tests, tenant-isolation tests, authorization tests, failure/replay tests, observability, documented recovery procedures and a verified deployment configuration.