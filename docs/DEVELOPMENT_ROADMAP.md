# Backend delivery roadmap

Priority follows business value and dependencies. Phase exit criteria are verification requirements. See [Implementation status](IMPLEMENTATION_STATUS.md) for current evidence.

| Phase | Work | Exit criteria |
| --- | --- | --- |
| 0. Discovery | Walk through real workflows with the owner and designated leads, identify systems of record and risks, and prioritize a first release. | Architecture-shaping questions answered, named process owners, and business requirements and acceptance examples agreed for the first slice. |
| 1. Architecture | Review service and data boundaries, schema proposal, Prisma selection, identity strategy, integration ownership, and operating constraints. | Owner approves the architecture and records decisions affecting foundation work. Conditional business designs remain pending their module review. |
| 2. Foundation | Initialize the independent Node.js and Express project and strict TypeScript. Validate environment configuration, connect a dedicated PostgreSQL instance, pin Prisma, establish migrations and CI, and add structured logs, centralized errors, validation, security middleware, liveness and readiness, OpenAPI/Swagger, and the test harness. Establish the approved identity, access, and audit foundation once its decisions and required provider are available. | CI build, type checks, startup/configuration tests, probes, API contract tests, and real PostgreSQL migration and integration tests pass. Before business access opens, session, permission, recovery, and audit tests pass for the approved flows. |
| 3. Core workflows | Implement the owner-approved first end-to-end slice. For each module, approve rules, then deliver schema and migrations, services and transactions, API, validation, permissions, tests, and documentation. | Per-module acceptance examples, authorization and transaction tests, and cross-module integration pass. The owner can verify the entire slice in staging. |
| 4. Advanced workflows | Add approved reporting, integrations, automation and rollout data imports. Test replay, exceptions and reconciliation against authoritative systems. | KPI totals reconcile, delivery incidents are recoverable, and integration owners verify normal and failure scenarios. |
| 5. Production readiness | Review security and production configuration, test system performance at agreed load, optimize database queries, verify logs and alerts, rehearse deployment and recovery, and perform staging acceptance. | Evidence includes load results against agreed targets, fresh and upgrade migration results, restore time and recovery cutoff, documented rollback, monitored deployment, and owner sign-off. |

## Dependency order for an approved release

The platform and access controls precede protected business workflows. In a scheduling-led release, customer, catalog and staff availability may enable booking. In a retail-led release, product catalog, stock and checkout may be the first slice. Billing roles and provider contracts must be established before any workflow depends on payment confirmation. Reports follow the authoritative transactions and approved metric definitions. Confirm the actual sequence during discovery.

## Quality evidence

| Test layer | Expected coverage |
| --- | --- |
| Unit | Validation, business transitions, permission rules, money calculations, and boundary dates for approved workflows. |
| HTTP/API | Supertest coverage for success, invalid requests, authentication, authorization, state conflicts, rate limits, and response contract. |
| PostgreSQL integration | Migration, constraints, transactions, rollback, concurrent updates and retry behavior, checked on a real PostgreSQL instance. |
| Business acceptance | Owner-reviewed scenarios including exception handling, approvals, operational handoffs, and source-of-truth reconciliation. |
| Release verification | End-to-end staging tests, performance, logging and alerting, backup/restore and rollback. Record the command, target, outcome, pass/fail/skip count, and relevant measurements. |

Automated fixtures or provider sandboxes support verification. Production business operations require the approved workflow and authoritative records.
