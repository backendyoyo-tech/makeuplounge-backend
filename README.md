# Makeup Lounge Backend

The platform foundation is an Express API on Node.js 24 with strict TypeScript and PostgreSQL through Prisma 7. The current API serves infrastructure probes and optional OpenAPI documentation. See [implementation status](docs/IMPLEMENTATION_STATUS.md) for verification and pending approvals.

## Run locally

1. Install Node.js 24 and provision a dedicated PostgreSQL development database. PostgreSQL 18 is the version exercised by the integration tests. Create a migration role authorized to create schemas and a separate login for the runtime.
2. Run `npm ci`. Copy `.env.example` to `.env`, set `DATABASE_URL` to the runtime login, and set `MIGRATION_DATABASE_URL` to the migration login for the same database. Supply PostgreSQL URLs and percent-encode reserved characters in credentials.
3. Run `npm run db:deploy`. As the migration owner or administrator, grant the runtime role access to the project schema. Use your actual runtime role name in the grant.

   ```sql
   GRANT USAGE ON SCHEMA makeuplounge TO makeuplounge_runtime;
   ```

4. Run `npm run dev`. The default local address is `http://127.0.0.1:3000`. Check `GET /health/live` and `GET /health/ready`. Set `ENABLE_API_DOCS=true` locally to open `/docs/` and `/openapi.json`.

Use `npm run build` and `npm start` to run compiled JavaScript. Use environment-specific credentials and separate the migration job from the application process. The application uses `DATABASE_URL` and the migrator prefers `MIGRATION_DATABASE_URL`. When running behind TLS ingress, set `TRUST_PROXY` to the trusted ingress addresses or networks and restrict direct access to the listener. Set only the approved browser origins in `CORS_ORIGINS`. Docs default to disabled. Apply ingress access controls before enabling them in a shared environment.

The general request limiter is per process. Configure shared enforcement at the ingress or through an approved shared store before using replicas. Infra probes bypass the application limiter. The readiness query checks connectivity, namespace existence, and the runtime role's `USAGE` privilege.

## Verify changes

| Command | Purpose |
| --- | --- |
| `npm run db:validate` | Validate the Prisma model. |
| `npm run typecheck` | Generate the Prisma client and type-check source and tests. |
| `npm test` | Run configuration and HTTP tests. |
| `npm run test:integration` | Test Prisma and readiness against PostgreSQL. Set `TEST_DATABASE_URL` to the dedicated test database after applying migrations and granting schema access. |
| `npm run build` | Generate the Prisma client and compile the backend. |

Use `npm run db:migrate -- --name <migration_name>` to author migrations against a dedicated development database. Review the SQL before applying it to shared environments with `npm run db:deploy`. The [GitHub Actions workflow](.github/workflows/backend.yml) uses a fresh PostgreSQL 18 container and ephemeral credentials for migration and integration checks.
