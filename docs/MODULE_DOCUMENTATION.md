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

## Integration between modules

- A module owns writes to its records. Other modules call explicit service interfaces or consume approved read projections. Cross-module writes that must commit together use an application service and one database transaction.
- Separate origin records from business references to break dependency cycles. For example, if a booking requires payment, billing can record the payment against an approved reference and the workflow can confirm the booking after checking that fact. The storage design depends on deposit and cancellation rules.
- Reporting queries apply the same record and field visibility as operational APIs. Revenue definitions and effective dates come from Finance and are reconciled against the authoritative records before publication.

For each approved module, maintain its workflow and state transitions, entities and data owner, integration contracts, authorization matrix, route and API contract links, transaction invariants, and verified acceptance results. See [Business requirements](BUSINESS_REQUIREMENTS.md).
