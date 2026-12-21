# Makeup Lounge backend architecture

The owner approved the platform architecture on 2026-12-21. Identity, tenancy, integration ownership, and business operating rules remain subject to discovery. See [Technical decisions](TECHNICAL_DECISIONS.md).

## Deployment and internal boundaries

```mermaid
flowchart LR
    Client[Approved API clients] --> Edge[TLS ingress]
    Edge --> API[Express modular monolith]
    API --> DB[(Project PostgreSQL)]
    API --> Telemetry[Logs and metrics]
    API -. Approved provider adapters .-> Providers[Identity, email or business providers]
```

Deploy one TypeScript codebase and one REST service behind a TLS ingress. Keep API instances free of durable local state so sessions, revocations, and database transactions behave consistently across replicas. Limit production inbound traffic to approved entry points. Use a separate PostgreSQL database and credentials per environment. Start with one deployment region subject to residency and recovery requirements.

Requests pass through request context and security middleware, then route-level validation and authentication as applicable. Controllers translate HTTP inputs and outputs. Services enforce authorization and business invariants and own transaction boundaries. Repositories contain parameterized database access where encapsulation is useful. Service interfaces and typed DTOs are the boundaries between modules.

| Concern | Proposed choice |
| --- | --- |
| Runtime and HTTP | Patched Node.js 24 LTS line, Express, strict TypeScript, npm with committed lockfile. [Node.js release schedule](https://nodejs.org/en/about/previous-releases) |
| Persistence | PostgreSQL with Prisma ORM 7.10.1 and reviewed migrations, verified on PostgreSQL 18.3. See [Technical decisions](TECHNICAL_DECISIONS.md). |
| Contracts and verification | Zod at HTTP and configuration boundaries, OpenAPI 3.1 with Swagger UI, Vitest and Supertest, plus integration tests against PostgreSQL matching the target major version. |
| Observability | Structured Pino logging with redaction, request IDs, request duration, and readiness. Metrics and alert thresholds will follow approved service targets. |
| Security middleware | Helmet, explicit proxy trust, allowlisted CORS, HTTP timeouts, and centralized errors. Configure TLS at the approved ingress and shared rate-limit enforcement before using multiple instances. Apply size limits on routes that accept request bodies. [Express production security guidance](https://expressjs.com/en/advanced/best-practice-security/) |

## Proposed source layout

```text
src/
  app.ts                 Express composition and dependency wiring
  server.ts              Startup, listener and graceful shutdown
  config/                Validated process configuration
  common/                Error and HTTP response contracts
  database/              Database client and transaction wiring
  middlewares/           Request context, security and error handling
  modules/
    health/              Liveness and readiness
    catalogue/           Published service catalogue and operator persistence
    enquiries/           Public appointment enquiry submission and persistence
    auth/                Identity and session workflows, once approved
    access/              Roles and permissions, once approved
  integrations/          Approved external-service adapters
tests/                   API and PostgreSQL integration tests
docs/                    Requirements, decisions and API contracts
```

Create folders when they contain implementation. Within each approved feature, colocate routes, controllers, services, validation schemas and module-private types. Add repositories and module-level unit tests where the code warrants them. The database client and migration files follow the approved Prisma version's layout.

The public client reads published catalogue entries and submits enquiries through two versioned API operations. The runtime can read catalogue records and link enquiries. Catalogue editing and enquiry review use separate PostgreSQL logins and operator commands. Confirmation stays with the team, and public submission returns a receipt ID.

## Integration architecture

- Identify the system of record, owner, direction of data flow, and external identifiers for each integration. Isolate provider details in adapters with explicit timeouts and sanitized diagnostics.
- When an approved webhook is required, verify origin using the provider's supported signature mechanism and the required request representation. Deduplicate by provider account and event identifier, handle out-of-order events, and reconcile against the authoritative provider.
- Use a transactional outbox and a worker from the same codebase when a workflow requires reliable post-commit delivery. Store only the data needed for delivery, keep outbound calls outside database transactions, and make processing idempotent with bounded retries and operator-visible failures. Defer the worker and queue until needed.
- Run versioned, reviewable releases through CI and staging, apply database migrations as a separate deployment step, and plan graceful drain and rollback compatibility. Keep runtime secrets in environment-specific secret storage.

Sizing and tenancy depend on [business decisions B1, B3, and B7](BUSINESS_REQUIREMENTS.md#decisions-requiring-approval). Review the [database design](DATABASE_DESIGN.md), [authentication design](AUTHENTICATION_AND_AUTHORIZATION.md), and [API conventions](API_DOCUMENTATION.md) before approval.
