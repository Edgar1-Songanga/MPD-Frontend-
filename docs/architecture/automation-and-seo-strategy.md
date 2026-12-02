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

The core package now provides versioned automation contracts, validation, tenant-scoped idempotency, atomic approval-gate repository contracts, handler orchestration, attempt recording contracts and bounded retry decisions. A database migration has been staged and syntax-tested inside a transaction that was rolled back. Its RLS was also tested with simulated client users and an assigned internal operator: each could see only the assigned/owned tenant, client requests were restricted to active contracted services, client users could not set privileged request columns, and only service_role could execute worker-claim RPCs or read raw automation payloads. The migration is not applied to the live database. A Supabase-backed execution repository, atomic execution/approval RPC and authenticated outbox-dispatch endpoint are now staged in code. A client workspace shell, post-login workspace resolver and tenant-scoped service-request API are also staged; they remain gated by the client_portal operation control. The migration and RLS were transaction-tested, including duplicate event submission (one execution and one pending approval only), client-role restrictions and automatic client audit logging. A scheduled trigger, execution worker with real domain handlers, approval decision API, client onboarding/invitation flow and private storage policies remain required before this can be called a complete production runtime. Workforce now has staged client-scoped employee and attendance schemas, operator-only write APIs, a client read-only view, audit triggers and transactional automation-outbox triggers. Its operation control remains disabled until the vertical is fully validated. Payroll, Academy, Compliance, Offshore, CV and Integrations also have tenant-scoped data foundations with module-specific RLS, audit and automation-outbox triggers; client service requests and domain changes can enqueue versioned automation events transactionally. These services remain planned and have no production workflows or provider connections yet.

## Implementation sequence

1. Review and apply the staged client tenancy, memberships, operator assignments and service-contract schema after release approval.
2. Generate database types from the applied schema and implement the Supabase repository adapter with atomic execution/approval persistence.
3. Configure the worker secret and scheduled trigger after deployment; implement the execution worker with real domain handlers, bounded concurrency, retries, dead-letter handling and idempotent processing.
4. Add a workflow orchestration service and operational monitoring.
5. Integrate each service domain through explicit workflow handlers and contract tests.
6. Complete client onboarding and invitations, then add client-facing status, approval, notifications and secure deliverable downloads.
7. Introduce AI-assisted classification, extraction and recommendations only behind permission checks, confidence thresholds, human review and audit trails. AI must not autonomously make high-impact employment, payroll, compliance or legal decisions.

The staged service catalogue registers Workforce, Payroll, Academy, Compliance, Offshore, CV and Integration services as planned. Corresponding operation controls, the client portal and the automation engine are staged disabled/in-development. No service is marked available by this migration.

## Search engine optimisation

SEO applies to public, indexable pages, not authenticated client or operator workspaces.

### Foundation before the landing page
- Define one canonical production origin and HTTPS policy.
- Keep private routes, APIs, authentication pages and client workspaces out of search indexes.
- Establish metadata conventions, canonical URL rules and social sharing metadata.
- Ensure public pages are server-rendered or statically rendered where appropriate.
- Maintain accessible semantic HTML, descriptive headings, image alternative text and fast page delivery.
- Authentication and authenticated dashboard route groups now emit noindex metadata; robots.txt disallows crawling private API, authentication, platform and workspace paths.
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