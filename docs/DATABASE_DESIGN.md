# PostgreSQL design proposal

The migrations create the `makeuplounge` namespace, the enquiry table, the service catalogue, managed website pages, and admin accounts and sessions. Each operator and application role has scoped access. The broader business identity and access design remains a proposal.

## Website content and admin access

`site_pages` has six predefined keys and stores draft and published JSON independently. The server validates content against the schema for the page. Saving a draft leaves the public version available. Publishing and unpublishing update the public snapshot and timestamp atomically. The version column prevents lost edits. The public credential has column-level read access to the page key and published snapshot.

`admin_accounts` and `admin_sessions` hold password verifiers, account status and version, session digests, and expiry. The admin application uses a dedicated role. Account provisioning uses a separate operator credential. See [admin API setup](../README.md#configure-the-admin-api) for database grants.

## Appointment enquiries

The enquiry module owns `makeuplounge.appointment_enquiries`. It stores a UUID receipt ID, required name and originating page, at least one contact method, optional service slug and message, and a database-set creation timestamp. PostgreSQL checks contact presence and accepted source pages. New service enquiries also store a foreign key to the selected catalogue service. Existing enquiry rows retain their captured slug and a null service reference.

A unique submission key and stored request fingerprint allow one receipt per submission, even if two requests race. The API runtime role can insert and select only the receipt fields used for retries. The reviewer role can read enquiry details for customer follow-up. The `(created_at, id)` index supports ordered review. See the [operator role grants](../README.md#run-locally).

## Service catalogue

The catalogue module owns `makeuplounge.catalogue_services`. Each row has a UUID, a unique slug, a name, a description, a publication flag, and creation and update timestamps. Price amount and currency are optional as a pair. PostgreSQL stores prices in `numeric(14,4)`, and the API formats them as decimal strings. A check constraint rejects incomplete, negative, or invalid prices. The `(published, slug)` index supports the public list and its cursor. [PostgreSQL numeric types](https://www.postgresql.org/docs/18/datatype-numeric.html)

Service enquiries retain the supplied slug for attribution and use the UUID foreign key for the live relationship. The editor can update details or unpublish a service while keeping the identifier and enquiry history intact. Use the [catalogue editor command](../README.md#manage-the-service-catalogue) to maintain real records.

Package options are validated together within the service row. Each option has a stable key, label, price, currency, and optional treatment breakdown. Appointment enquiries retain the selected option key and label for staff even if catalogue wording changes later.

## Gallery and contact operations

`site_media` stores generated IDs and validated file metadata. The backend stores file bytes in its persistent media directory. A publication transaction changes both the page snapshot and `site_page_media`. The public media endpoint checks these links before serving any object.

`contact_queries` stores general customer messages and staff resolution timestamps. The public credential may insert a new query and read only the receipt fields needed for duplicate detection. The admin credential can read inbox fields and update the resolution timestamp.

## Identity and access ERD

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : receives
    ROLES ||--o{ USER_ROLES : assigned_as
    ROLES ||--o{ ROLE_PERMISSIONS : includes
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : grants
    USERS ||--o{ SESSIONS : establishes
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS o|--o{ AUDIT_EVENTS : acts_in
```

The ERD illustrates the local-password and server-side session proposal. An external identity provider could replace local credentials and reset tokens with unique provider identity links. The diagram shows global roles. Confirm tenant and location scope before adopting that assignment model.

| Table and owner | Proposed key fields and constraints | Access paths |
| --- | --- | --- |
| `users`, identity | UUID PK, normalized login identifier unique and required for local auth, password hash for local auth, constrained status, creation and update timestamps. Confirm supported identifiers and normalization before release. | Unique login identifier, PK. |
| `roles`, access | UUID PK, stable unique role code, display name. | Unique code, PK. |
| `permissions`, access | UUID PK, stable unique permission code. | Unique code, PK. |
| `user_roles`, access | Composite PK `(user_id, role_id)` with FKs to both parents for the global case. | Reverse index `(role_id, user_id)`. Revisit keys if scoped assignments are required. |
| `role_permissions`, access | Composite PK `(role_id, permission_id)` and FKs to both parents. | Reverse index `(permission_id, role_id)` for impact review. |
| `sessions`, identity | UUID PK, non-null user FK, unique session verifier digest, created, last active, absolute expiry and nullable revocation timestamps. Expiry must follow creation. | Unique digest, `(user_id, revoked_at)` for account-wide revocation, expiry index for cleanup. |
| `password_reset_tokens`, identity | UUID PK, non-null user FK, unique verifier digest, issued, expiry, consumed and revoked timestamps. The reset transaction checks expiry and current account status under lock before consumption. | Unique digest, `(user_id, issued_at)` for invalidation and expiry index for cleanup. |
| `audit_events`, audit | UUID PK, event type, outcome, timestamp, correlation ID, optional actor FK and typed subject reference where applicable, minimal approved metadata. Actor can be absent for system or unauthenticated events. | `(actor_user_id, occurred_at)`, `(subject_type, subject_id, occurred_at)` for approved investigations. |

Use required foreign keys with restricted deletion where history or permission integrity depends on the parent. Allow controlled cleanup of transient credential records after expiry and approved retention. Preserve the lifecycle of durable audit records through a separately authorized retention process. For external identity, store a unique issuer and subject pair independently of mutable email addresses.

## Candidate business entities

| Boundary | Proposed entities and relationships | Design gate |
| --- | --- | --- |
| Organization and sites | Legal entity and location as reference records if needed. Money, stock, reservations, and access attach to the required scope. | Determine whether locations share customers, staff, inventory, invoicing, and access. If isolation is required, make scope explicit in queries and relationships and use scoped foreign keys for same-scope links. |
| Customer and service catalog | Customer, optional multiple contacts, service category to many offerings, and effective prices or quoted snapshots if historical pricing is needed. Bookings may link customer and recipient separately if required. | Decide who buys and receives, identity matching and consent rules, and which prices and contact details need historical versions. |
| Workforce and booking | Staff profile with optional unique login link, scheduling rules and exceptions, appointment, appointment item when multiple services are needed, and reservation per constrained resource if approved. | Confirm time zones, capacity and buffers, hold behavior, staff/location eligibility, and blocking status transitions. |
| Packages and offers | Offer rules and entitlement or redemption records only if the advertised, sold, and redeemed units require separate lifecycles. | Clarify validity, stacking, quantity, refund reversal and when redemption is final. |
| Billing | If owned internally, invoice and lines, payment, invoice allocation for split payments when required, and refund linked to the original payment. Link provider IDs or accounting identifiers when an external system owns the records. | Confirm payer, invoice numbering scope, taxes, accepted money flows, posting/immutable fields, and reconciliation authority. |
| Stock and procurement | Product/SKU, optional supplier and purchase records, and stock movement per SKU and stocking location. A current balance projection is optional and must reconcile to movements. | Confirm units, whether purchases are tracked, stock locations, adjustment approvals, lot/expiry needs, and treatment of negative stock. |
| Operations and reporting | Task, assignment, and approval records for approved operations flows. Reports initially query authoritative business records with a defined effective date and visibility scope. | Confirm workflow, KPI and export definitions, reporting access, and acceptable latency. |

## Integrity and concurrency

- Use UUID primary keys for independently referenced records, composite uniqueness for relationships, and explicit FKs and delete policies. Index referencing keys and confirmed query shapes. For example, a scoped date list can use an index on scope, date, and ID in the API's sort order. Keep mutable record timestamps in `timestamptz` and capture the IANA timezone separately when local appointment or reporting semantics matter.
- For exclusive resource capacity, consider a PostgreSQL exclusion constraint over resource ID and a half-open occupied time range. Review `btree_gist` availability on the target host and use the index predicate only for approved blocking states. Capacity greater than one requires a different allocation model. Transactionally change all reservations and booking state together, and test two concurrent writes and rollback on a failed reschedule. [PostgreSQL range constraints](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)
- Store exact money amounts with their currency and use an explicit rounding policy after jurisdiction and source-of-truth decisions. Use `numeric` with a precision and scale derived from those rules, or integer minor units when the workflow supports them. Snapshot approved invoice-line amounts at issue. Use scoped uniqueness for external identifiers and lock settlement records or use suitable isolation when applying payments, allocations or refunds. Cross-row limits require transactions and concurrency tests. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- When stock is approved, update movements and any balance projection atomically. Use a consistent lock order for transfers. Apply negative-stock and reversal rules only when established. Enforce duplicate provider events and external imports through unique source keys and observable reconciliation.
- Apply checks for same-row invariants and locks or retryable serializable transactions for cross-row invariants as appropriate. Retries repeat the complete database transaction with bounded backoff. Keep provider calls outside retried transactions. Use explicit deactivation, lifecycle transitions, archival or anonymization only where the workflow and retention requirements support them.

## Migrations and recovery

Keep immutable, reviewed migrations in source control. CI applies them to a clean PostgreSQL database and tests upgrades from a representative prior schema as soon as upgrades exist. Review custom SQL, extension support, lock impact, any data backfill, and rollout order. Run production migrations with a dedicated database role and a single deployment job. The runtime uses a separate least-privilege role. Record migration versions and deployment results. Use additive changes and staged backfills when a rollout spans application versions.

Evaluate managed PostgreSQL backups with point-in-time recovery and encrypted access-controlled storage. The owner and operator must agree on RPO, RTO and retention. Restore to an isolated environment, validate schema, data and constraints, verify the application can serve from the restore, and record actual recovery time and recoverable cutoff before launch. Confirm incident ownership and rehearse recovery on the ongoing schedule agreed by the operator. [PostgreSQL continuous archiving and recovery](https://www.postgresql.org/docs/current/continuous-archiving.html)
