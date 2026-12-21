# Technical decisions

## Decision register

| ID | State | Decision and rationale |
| --- | --- | --- |
| TD-01 | Mandated by brief | Independent backend-only modular monolith. Use Node.js, Express, strict TypeScript, PostgreSQL, and versioned REST. Keep database, credentials, code, and business rules exclusive to this project. |
| TD-02 | Approved 2026-12-21 | The project owner approved Prisma. Pin Prisma 7.10.1 for the foundation and verify reviewed migrations and runtime queries on PostgreSQL 18. Continue to validate any custom SQL and introspection when approved modules need database-specific features. [Prisma 7 documentation](https://www.prisma.io/docs/v7/getting-started) |
| TD-03 | Proposed | Use PostgreSQL-backed opaque browser sessions and persisted RBAC. Confirm the login provider, client origins and resource scope before finalizing local credentials and access tables. |
| TD-04 | Proposed | Use Zod, Pino, Vitest, Supertest, npm and OpenAPI 3.1. Run integration tests using PostgreSQL so the test environment exercises production constraints and transaction semantics. |
| TD-05 | Open | Confirm legal-entity and location scope, hosting and region, PostgreSQL major and extension policy, external integrations, and recovery requirements. |

## Persistence evaluation

| Option | Fit | Cost |
| --- | --- | --- |
| Prisma ORM | A declarative model and typed client suit the expected relational application queries. The migration workflow supports review and custom database operations. | PostgreSQL-specific features still need explicit migration review and direct database tests. Major upgrades require checking client generation, migration tooling and deployment compatibility. |
| Kysely with `pg` | A type-safe SQL query builder gives direct control over PostgreSQL queries and transactions. It includes migration facilities and suits teams that manage a SQL-first schema and type models. [Kysely PostgreSQL setup](https://kysely.dev/docs/getting-started?dialect=postgres) · [Kysely execution and migrations](https://www.kysely.dev/docs/recipes/splitting-query-building-and-execution) | The team would own database type generation or maintenance and write more relationship shape and mapping code for ordinary application queries. |

The foundation uses Prisma's supported 7.x release line. Schema validation, client generation, a fresh migration, and a runtime query were verified with Node.js 24.14.0 and PostgreSQL 18.3. Relational constraints and business transactions will be tested with the modules that introduce them.

Prisma CLI's configuration dependency resolved to an Effect release flagged by npm audit. A package override scoped to `@prisma/config` pins Effect 3.22.6. Review whether the override is still needed when upgrading Prisma. [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw)

For every decision that changes architecture or business rules, record the context, decision, affected scope, trade-offs, approving owner and date. Link the applicable [business decision](BUSINESS_REQUIREMENTS.md#decisions-requiring-approval).
