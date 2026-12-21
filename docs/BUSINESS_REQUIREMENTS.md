# Makeup Lounge business requirements

Status: Discovery draft for owner review

## Confirmed requirements

- Makeup Lounge needs an independent, backend-only system to centralize its approved business operations, records, and management workflows. It must use its own codebase and PostgreSQL database, with no reuse of AGHORI tables or business logic.
- The platform must support versioned REST APIs, secure authentication and account lifecycle, role and permission checks, auditability, data integrity, testing, and documentation.
- Business workflows, first-release modules, and scope must be confirmed before implementation of business rules. The owner must review the architecture before foundation development.
- The project brief identifies ten discovery areas. Specific services, roles, transactions, launch features, and integrations remain open. The initial workspace contained no business documentation or code.

## Working assumptions to validate

| Assumption for planning | Impact if false |
| --- | --- |
| A staff-facing browser client may be the first consumer. | Public booking, partner access, native apps, and different hosting origins change the identity and API boundary. |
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

Discovery is complete for a release slice when its purpose, actors, sources of truth, rules, exclusions, and acceptance examples have been reviewed by the owner or designated leads. See [Module documentation](MODULE_DOCUMENTATION.md) and [Delivery roadmap](DEVELOPMENT_ROADMAP.md).
