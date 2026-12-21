# REST API conventions and proposed foundation endpoints

The health endpoints and opt-in documentation routes are implemented. The [OpenAPI source](../src/common/openapi.ts) defines the current health contract. The conventions below apply when application modules are approved.

| Method and path | Behavior |
| --- | --- |
| `GET /health/live` | Return `200` if the process can serve HTTP. |
| `GET /health/ready` | Return `200` when PostgreSQL is reachable and the runtime role can use the migrated schema, or `503` when unready. |
| `GET /openapi.json` | Serve the OpenAPI document when `ENABLE_API_DOCS=true`. |
| `GET /docs/` | Serve Swagger UI when `ENABLE_API_DOCS=true`. Restrict production exposure at the ingress if enabled. |

Use `/api/v1` for application REST resources. Use plural nouns for collections and HTTP method semantics for reads and writes. Document domain actions and state changes explicitly once the workflow is approved. The identity route contract depends on client and identity-provider approval. Probe responses expose minimal status.

## Request and response policy

- Validate path parameters, query and body with Zod. Use allowlists for fields, filters and sort options. Enforce supported content types and body limits, then map approved attributes into service inputs and response DTOs.
- Use `data` for a successful resource result and `data` plus `page` metadata for lists where pagination is needed. Use `201 Created` with a resource location when applicable and `204 No Content` for operations with no response body.
- Prefer bounded cursor pagination and deterministic ordering with the resource ID as a tiebreaker. A cursor is valid for its sort, filter and access scope. Document the default order, page bounds, supported filters and search fields per list. Apply authorization filters before pagination, search and count. Design indexes from real query patterns and use totals only where required.
- Centralize errors as `application/problem+json` with standard problem fields, a stable application code, request ID, and field details for safe validation errors. Use `400` for malformed requests, `401` for required or invalid authentication, `403` for forbidden actions, `404` for absent resources or when the resource visibility policy conceals them, `409` for state conflicts, `422` for validated request content that fails field or business constraints, and `429` for rate limits. Honor applicable response headers and keep provider details, SQL, stack traces, and sensitive identifiers out of client errors. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)
- For an approved retryable mutation that requires idempotency, document key scope, payload matching, concurrent requests, expiry and the replay response. Store the deduplication result atomically with the mutation when both are database-owned. For external side effects, reconcile against the provider and use its supported idempotency guarantees.
- Record endpoint auth requirements, headers, status codes, schema, examples, side effects and failure cases in OpenAPI. Check consistency between the contract and actual endpoint tests before release. Publish breaking contract changes under a new version with an approved migration window. [OpenAPI 3.1 specification](https://spec.openapis.org/oas/v3.1.2.html)
