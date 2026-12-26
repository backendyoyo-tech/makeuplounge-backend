# Makeup Lounge business requirements

Status: Discovery draft for owner review

## Confirmed requirements

- Makeup Lounge needs an independent backend to centralize its approved business operations, records, and management workflows, plus an internal website admin panel. It must use its own codebase and PostgreSQL database, with no reuse of AGHORI tables or business logic.
- The platform must support versioned REST APIs, secure authentication and account lifecycle, role and permission checks, auditability, data integrity, testing, and documentation.
- Business workflows, first-release modules, and scope must be confirmed before implementation of business rules. The owner must review the architecture before foundation development.
- The project brief identifies ten discovery areas. Specific services, roles, transactions, launch features, and integrations remain open. The initial workspace contained no business documentation or code.
- The owner supplied the six-page public website brief below. It informs public content and appointment workflows. The first-release order and the system responsible for each content area are pending.
- The owner approved one appointment enquiry flow across all six pages. When a customer submits an enquiry, the team contacts them to confirm. Each enquiry records the originating page and the applicable service when supplied.
- The owner approved the Our Services catalogue backend. It publishes approved service names and descriptions, includes pricing where available, and passes the selected service into the shared enquiry flow.
- The owner authorized a staff admin panel to manage content across all six public pages. The page editors support drafts and publishing. Catalogue records and appointment enquiries remain shared with their existing workflows.
- Staff upload photos and reels through the gallery editor. Customers can submit general queries on Contact Us, and staff review them in a separate inbox.

## Service pricing source

The supplied 20 January 2026 price list defines the catalogue for this release. The catalogue contains eight offerings with sixteen INR options, including HD and Airbrush bridal looks, Side Bride and children's looks, Basic and Premium Pre-Bride and Pre-Groom packages, and three groom artist tiers. The four pre-wedding packages retain their printed treatment breakdowns and totals. The brochure terms remain business reference material. Enquiries continue to be confirmed by staff.

## Public website brief

| Page | Requested content and action | Backend implications |
| --- | --- | --- |
| Home | Premium hero, brand introduction, featured makeup experiences, bridal showcase, Why Makeup Lounge, Instagram preview, and a Book an Appointment CTA. | Confirm the source for brand copy and curated features. Reuse published services and portfolio items for featured sections. Use the shared enquiry flow and confirm the Instagram account and preview approach. |
| Our Services | Makeup services from the catalogue, descriptions, pricing where available, and a booking CTA. | Expose approved public service details from the catalogue. Display a price only when available and approved for publication. Pass the originating page and selected service to the shared enquiry flow. |
| Bridal & Groom | Bridal makeup, groom looks, wedding portfolio, bridal transformations, and a wedding appointment enquiry CTA. | Reuse published catalogue and portfolio entries with wedding categories. Use the shared enquiry flow and pass the service when available. |
| Our Artists | Artist photographs, profiles, expertise, specializations, and professional introductions. | Define an explicitly public artist profile and its published fields. Confirm who supplies and approves photos and biographies. |
| Our Work / Gallery | Bridal and party makeup, client transformations, groom looks, and real client photographs. | Use approved portfolio items and media across the site. Confirm who can publish or withdraw client photos and how permission for public use is recorded. |
| Contact Us | Association with Hair Rap by YOYO, address and location, contact information, and appointment enquiry. | Confirm approved brand wording, contact and location details. Use the shared enquiry flow. |

### Appointment enquiry workflow

1. The customer submits the shared enquiry form from any public page. The first API accepts a name, an email address or phone number, the page, an optional service slug, and an optional message.
2. The backend records the enquiry with its attribution and returns a receipt ID. The receipt acknowledges submission. Availability and appointment confirmation are handled by the team after contact.
3. Authorized team members review contact details and follow up. The initial backend provides a read-only operator command. Agree on reviewer access and enquiry retention before exposing the form in production.

See the [appointment enquiry API](API_DOCUMENTATION.md#appointment-enquiry) and [service catalogue API](API_DOCUMENTATION.md#service-catalogue) for the contracts. The catalogue editor can enter approved service records and prices when available. Confirm ownership and content for public artist profiles, approved portfolio assets, Instagram preview, and brand and contact details.

## Working assumptions to validate

| Assumption for planning | Impact if false |
| --- | --- |
| The public website and staff tools may launch in separate slices. | The launch order determines when to expose public reads or enquiry submission and when staff authentication and editorial permissions are needed. |
| A modular monolith and one project-owned PostgreSQL deployment are suitable for the first release. | Independent legal entities, residency rules, or separation requirements may change the data isolation design. |
| Existing tools may retain ownership of some records. | If Makeup Lounge takes ownership, each affected workflow needs import, reconciliation, retention, and support procedures. |

The module and schema proposals use these assumptions to illustrate design choices. The owner still needs to confirm the operating model.

## Discovery plan

| Activity | Participants to identify | Evidence and decisions |
| --- | --- | --- |
| Establish the business model and release goal | Owner, operations lead | Map revenue streams, service channels, legal entities, locations, opening hours, expected volumes, and first-release outcomes. Identify which decisions the owner delegates. |
| Walk through recent real examples | Front desk, service staff, operations lead | Follow inquiry through quotation or booking, delivery, payment, and follow-up where those stages exist. Walk through an ordinary day and an exception day. Record actor, trigger, input, handoff, state transition, permission, and expected outcome at each step. |
| Review money and product flows | Finance lead, stock or purchasing lead | Inspect redacted invoices, till or gateway settlements, cancellations, refunds, closing reports, purchase receipts, and stock adjustments where applicable. Identify source systems, reconciliation controls, and approvers. |
| Review access, reporting, and integrations | Owner, managers, system and data owners | Define the access matrix, sensitive fields, audit events, KPI formulas, integration ownership, import requirements, and operating constraints. Identify privacy jurisdictions and required data retention before capture or import. |
| Prioritize and validate | Owner and workflow leads | Classify each capability as launch, later, or out of scope. Review workflow maps and acceptance examples, resolve architecture decisions, and approve the first delivery slice. |

Use redacted sample records and process descriptions for discovery. For each approved workflow, record its owner, initiating actor, source of truth, allowed transitions, exceptions, approval authority, data retention, and at least one pass and fail acceptance example. Track unresolved items with an owner, affected phase, and decision needed.

## Discovery areas

| Area | What to confirm | Evidence or case to walk through |
| --- | --- | --- |
| Customers | Individual versus group buyer, payer versus recipient, contact channels, history, preferences, segmentation, communications, consent, duplicate handling, and visibility. | New inquiry, returning customer, duplicate or shared contact, and history access. |
| Services | Service and product lines, categories, locations and channels, pricing basis, duration, custom quotes, and service availability. | Price change after quote, on-site and off-site delivery if applicable, and a variable-duration service. |
| Appointments | Whether booking exists, who books, walk-ins and waitlists, staff and equipment needs, capacity by location, schedule exceptions, holds, confirmation, changes, and no-shows. | Competing requests for a slot, staff absence after confirmation, and cancellation or reschedule. |
| Staff | Employees, contractors, responsibilities, skills, availability, schedules, leave approvals, location assignments, and what performance data is observed. | Substitute assignment, time-off conflict, and offboarding. |
| Packages and offers | Prepaid bundles or promotions, coupons, eligibility, validity, redemption, transfers, refunds, and stacking. | Redemption against a prior sale, concurrent use, expiration, and cancellation. |
| Billing and payments | Quote-to-invoice workflow, cash and online channels, deposits, partial or split payments, balances, refunds, currency, tax, numbering, and reconciliation. | Deposit plus balance, a refund, and financial close or settlement reconciliation. |
| Inventory | Retail and consumables, SKUs and units, suppliers, purchase receipts, transfers, consumption, stock counts, and low-stock rules. | Receipt discrepancy, consumption during service, adjustment approval, and a concurrent sale or transfer. |
| Operations | Daily work, task assignment, handoffs, evidence, approvals, activity tracking, and escalation. | Opening or closing process and an exception requiring supervisor approval. |
| Reports and business intelligence | Decision makers, KPI definitions, dimensions, date and timezone rules, freshness, access, and exports. | Reconcile a report total to source records, including late payments or refunds. |
| Administration and access | Staff and customer identities, identity provider, super admin/admin/manager/employee responsibilities, resource scope, high-risk actions, audit access, and account recovery. | New staff onboarding, access across sites, privilege changes, and departing or locked-out administrator. |

During discovery, explicitly check for retail, off-site or bridal projects, training, recurring services, and other lines the owner describes. Model the actual unit of work and the difference between buyer, recipient, performer, and payer wherever the workflow requires it.

## Decisions requiring approval

| ID | Decision | Needed before |
| --- | --- | --- |
| B1 | Business lines, legal entities and locations, data isolation, timezones, expected scale, and launch outcome. | Architecture lock for topology and data scope. |
| B2 | First-release users and clients, identity source, initial account administrator, access scope, and MFA or account recovery needs. | Auth and authorization approval. |
| B3 | Systems of record, data to import, integration boundaries, sensitive fields, residency, and retention obligations. | Architecture lock for material constraints, then each affected module. |
| B4 | First end-to-end workflow, eligible customers, state transitions, scheduling or delivery rules, and exception approvals. | First business module design. |
| B5 | Money ownership, jurisdiction and currency, invoice and tax policies, settlement and refund authority, and financial controls. | Billing or payment schema and integration. |
| B6 | Stock and purchase policies, operations approvals, package rules, and management KPI definitions. | Each affected module. |
| B7 | Hosting, support and uptime expectations, backup retention, recovery point objective (RPO), and recovery time objective (RTO). | Foundation environment selection for constraints, production release for agreed targets. |
| B8 | Public website content ownership, catalogue price visibility, artist and photo publishing, and Instagram preview. | Each public content API or integration. |
| B9 | Authorized enquiry reviewers and retention schedule. | Production exposure of the enquiry form. |

Discovery is complete for a release slice when its purpose, actors, sources of truth, rules, exclusions, and acceptance examples have been reviewed by the owner or designated leads. See [Module documentation](MODULE_DOCUMENTATION.md) and [Delivery roadmap](DEVELOPMENT_ROADMAP.md).
