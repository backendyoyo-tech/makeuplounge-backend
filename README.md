# Makeup Lounge Backend

The backend uses Express on Node.js 24 with strict TypeScript and PostgreSQL through Prisma 7. It accepts [appointment enquiries](docs/API_DOCUMENTATION.md#appointment-enquiry) from all six public website pages and provides health probes and optional OpenAPI documentation.

## Run locally

1. Install Node.js 24 and provision a dedicated PostgreSQL development database. The integration tests use PostgreSQL 18. Provision a migration role with schema creation privileges, an API runtime login, and a separate enquiry reviewer login.
2. Run `npm ci`. Copy `.env.example` to `.env`, set `DATABASE_URL` to the runtime login, and set `MIGRATION_DATABASE_URL` to the migration login for the same database. Supply PostgreSQL URLs and percent-encode reserved characters in credentials.
3. Run `npm run db:deploy`. As the migration owner or administrator, grant the runtime and enquiry reviewer roles access. Use the actual PostgreSQL role names provisioned for the environment.

   ```sql
   GRANT USAGE ON SCHEMA makeuplounge TO makeuplounge_runtime;
   GRANT INSERT, SELECT (id, submission_key, request_fingerprint)
     ON makeuplounge.appointment_enquiries TO makeuplounge_runtime;
   GRANT USAGE ON SCHEMA makeuplounge TO makeuplounge_enquiry_reviewer;
   GRANT SELECT (id, name, email, phone, source_page, service_slug, message, created_at)
     ON makeuplounge.appointment_enquiries TO makeuplounge_enquiry_reviewer;
   ```

4. Run `npm run dev`. The default local address is `http://127.0.0.1:3000`. Check `GET /health/live` and `GET /health/ready`. Set `ENABLE_API_DOCS=true` locally to open `/docs/` and `/openapi.json`.

Use `npm run build` and `npm start` to run compiled JavaScript. Use environment-specific credentials and separate the migration job from the application process. The application uses `DATABASE_URL` and the migrator prefers `MIGRATION_DATABASE_URL`. When running behind TLS ingress, set `TRUST_PROXY` to the trusted ingress addresses or networks and restrict direct access to the listener. Set only the approved browser origins in `CORS_ORIGINS`. Docs default to disabled. Apply ingress access controls before enabling them in a shared environment.

General and enquiry-specific rate limits are per process. Configure shared enforcement at the ingress or through an approved shared store before using replicas. Infra probes bypass the application limiter. Readiness checks PostgreSQL connectivity, the migrated enquiry table, and the runtime privileges for submission.

## Review enquiries

After `npm run build`, set `ENQUIRY_REVIEW_DATABASE_URL` in the authorized operator's environment and run `npm run enquiries:list -- --limit 25`. The command returns the newest enquiries with their contact details and page and service attribution. When `nextCursor` contains an ID, pass it to `npm run enquiries:list -- --after <nextCursor>`. Restrict access to the reviewer credential and the command's output because it contains customer contact details.

## Verify changes

| Command | Purpose |
| --- | --- |
| `npm run db:validate` | Validate the Prisma model. |
| `npm run typecheck` | Generate the Prisma client and type-check source and tests. |
| `npm test` | Run configuration and HTTP tests. |
| `npm run test:integration` | Test Prisma, readiness, enquiry retries and reviewer access against PostgreSQL. Apply migrations to the test database and set `TEST_DATABASE_URL` and `TEST_ENQUIRY_REVIEW_DATABASE_URL` to its runtime and reviewer logins. |
| `npm run build` | Generate the Prisma client and compile the backend. |

Use `npm run db:migrate -- --name <migration_name>` to author migrations against a dedicated development database. Review the SQL before applying it to shared environments with `npm run db:deploy`. The [GitHub Actions workflow](.github/workflows/backend.yml) uses a fresh PostgreSQL 18 container and ephemeral credentials for migration and integration checks.
