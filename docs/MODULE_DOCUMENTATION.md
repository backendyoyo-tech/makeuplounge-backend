# Module boundaries and dependencies

The following modules are candidates from the project brief. A dependency applies only when the approved workflow uses that capability. Owners below are proposed operational reviewers to identify during discovery.

| Module | Owns | Likely prerequisites or inputs | Reviewer |
| --- | --- | --- | --- |
| Identity, access, and audit | Login identities, account status, session lifecycle, roles, permissions, and administrative audit | PostgreSQL, approved identity source and login clients, delivery provider for local password reset | Owner and administrator |
| Customers | Customer profile, approved contact and preference data, customer identity resolution | Identity and access for operators, approved data-isolation and retention policy | Customer operations |
| Service catalog | Service categories, offerings, duration and price definitions | Location and pricing model if applicable | Service lead |
| Staff | Staff profile, qualifications, work schedules, leave, and assignments within the staff workflow | Optional identity link, location if needed, catalog for service eligibility if approved | Operations lead |
| Appointments | Bookings, bookings' service details, resource reservations, and lifecycle | Customer, catalog, staff/availability and location where required. A billing prerequisite may apply to confirmation policy. | Booking lead |
| Packages and offers | Package and promotion definitions, eligibility, entitlements and redemption if required | Catalog for covered items, billing for sale facts, delivery workflow for redemption events | Owner and finance |
| Billing and payments | Approved invoice, payment, refund, and allocation records, or linked references when an external system is authoritative | Payer identity and billable transactions or quotes, approved external system or gateway | Finance lead |
| Inventory and suppliers | Products, supplier and procurement references, receipts, stock movement, and count adjustments | Location and units policy, optional service consumption or retail sales inputs | Purchasing or inventory lead |
| Operations | Approved task, assignment, approval, and exception workflows | Identity and access, staff and related source records where needed | Operations lead |
| Reporting | Approved KPI queries, report access, export rules, and reconciliations | Accepted source modules and business definitions | Owner and finance |

Location and legal-entity records are shared reference data only if the operating model requires them. A staff profile and a login identity have separate lifecycles. Customer history and reporting read the source modules where permitted. Communications, payment processors, accounting, and import/export are integration capabilities and gain module or storage boundaries when approved workflows need them.

## Public website dependencies

The [six-page website brief](BUSINESS_REQUIREMENTS.md#public-website-brief) gives the public client these candidate backend dependencies.

| Capability | Dependency and scope to confirm |
| --- | --- |
| Public service catalogue | The backend stores approved service descriptions and optional public prices. Public reads return published entries. Our Services passes the selected entry's slug into the shared enquiry form. |
| Artist profiles and portfolio | Publish approved artist information and client media. Shared service and portfolio items can support the Home, Bridal & Groom, and Gallery pages. Confirm the editorial owner, approval workflow, and how public media is removed when permission changes. |
| Contact and brand content | Use the approved Hair Rap by YOYO association, address, location, and contact details. Identify the source of this content and of the Instagram preview before adding storage or a provider integration. |
| Appointment enquiries | One approved intake flow stores name, contact details, originating page, and the available service slug. The internal reviewer reads enquiries for manual confirmation. A future confirmed appointment would belong to the scheduling module. |

Public reads return approved content fields. Staff profile records, unpublished media, and enquiry contact details require an authorized internal path when managed by this backend.

## Appointment enquiries

- The enquiry module owns customer-submitted contact details, page and service attribution, and the receipt. The service slug is supplied by the website from a published catalogue entry. Existing enquiries retain earlier captured slugs.
- The public API offers submission. The internal review command lists enquiries newest first with pagination, using a separate read-only PostgreSQL credential. Team members contact the customer through their existing process.
- Integration coverage verifies that a single submission key produces one record even for concurrent retries, while an enquiry intentionally submitted with a different key gets a separate receipt.

## Service catalogue

- Operators use a dedicated editor credential to update a service by slug and control publication. Missing price data is stored as null and omitted from public results.
- The public endpoint lists published services, supports a stable cursor and text search, and returns the slug used by all public enquiry CTAs with a selected service.
- The enquiry service resolves the selected slug to a published service at submission. When a service is unpublished, earlier enquiries remain linked and accepted retries still return their original receipts.

## Website content and admin API

- The site content module stores a draft and published snapshot for each page. Public callers can read only the published snapshot. Page schemas model the sections from the website brief, including image URLs and alt text.
- A separate admin frontend consumes `/api/v1/admin`. The backend uses a dedicated PostgreSQL credential and session authentication for editing and publishing pages, maintaining service records, and reviewing enquiries. Staff confirm appointments through the existing follow-up workflow. See the [frontend integration handoff](FRONTEND_HANDOFF.md).
- Photos and reels are uploaded through the page editor. Draft files can be previewed by staff. Public media availability follows the published page that references it.
- The contact inbox records general questions separately from appointment enquiries. Staff can mark a query resolved or reopen it.

## Integration between modules

- A module owns writes to its records. Other modules call explicit service interfaces or consume approved read projections. Cross-module writes that must commit together use an application service and one database transaction.
- Separate origin records from business references to break dependency cycles. For example, if a booking requires payment, billing can record the payment against an approved reference and the workflow can confirm the booking after checking that fact. The storage design depends on deposit and cancellation rules.
- Reporting queries apply the same record and field visibility as operational APIs. Revenue definitions and effective dates come from Finance and are reconciled against the authoritative records before publication.

For each approved module, maintain its workflow and state transitions, entities and data owner, integration contracts, authorization matrix, route and API contract links, transaction invariants, and verified acceptance results. See [Business requirements](BUSINESS_REQUIREMENTS.md).
