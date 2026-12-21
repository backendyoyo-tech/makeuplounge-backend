# REST API conventions and proposed foundation endpoints

The health endpoints, opt-in documentation routes, public service catalogue, and appointment enquiry intake are implemented. The [OpenAPI source](../src/common/openapi.ts) defines the current contract.

| Method and path | Behavior |
| --- | --- |
| `GET /health/live` | Return `200` if the process can serve HTTP. |
| `GET /health/ready` | Return `200` when PostgreSQL is reachable and the runtime role can use the migrated schema, or `503` when unready. |
| `GET /openapi.json` | Serve the OpenAPI document when `ENABLE_API_DOCS=true`. |
| `GET /docs/` | Serve Swagger UI when `ENABLE_API_DOCS=true`. Restrict production exposure at the ingress if enabled. |
| `GET /api/v1/services` | List published services and optional public prices. |
| `POST /api/v1/appointment-enquiries` | Receive an enquiry from any public page for staff follow-up. |

Use `/api/v1` for application REST resources. Use plural nouns for collections and HTTP method semantics for reads and writes. Document domain actions and state changes explicitly once the workflow is approved. The identity route contract depends on client and identity-provider approval. Probe responses expose minimal status.

## Service catalogue

`GET /api/v1/services` returns `data` and `page.nextCursor`. Each service contains `slug`, `name`, and `description`. If a public price is available, the object also contains `price` with a decimal-string `amount` and three-letter `currency`. A service without a public price has no `price` field.

Use `limit` for 1–100 records per page, with a default of 24. Results are sorted by slug. Pass `page.nextCursor` as `after` on the next request and keep the same search term. A null cursor indicates the last page. The optional `q` parameter matches literal text in the name or description case-insensitively. Unsupported query parameters return `400`.

When a visitor clicks the appointment CTA on a service, submit that result's `slug` as `serviceSlug` with `sourcePage: "our-services"` in the existing appointment enquiry request.

## Appointment enquiry

Send an uncompressed JSON body of up to 16 KB and a random version 4 UUID in the `Idempotency-Key` header. Use the same key and payload to retry one submission and generate a fresh key for a new submission.

| Field | Use |
| --- | --- |
| `name` | Required customer name, up to 100 characters. |
| `email` | Email address for follow-up, up to 254 characters. Supply this, a phone number, or both. |
| `phone` | Phone number for follow-up, up to 40 characters and 7–15 digits with optional common formatting. |
| `sourcePage` | Required page identifier. Use `home`, `our-services`, `bridal-groom`, `our-artists`, `gallery`, or `contact`. |
| `serviceSlug` | Optional `slug` from the published service catalogue, up to 100 characters. Omit it on a general enquiry. When supplied, the backend records the selected service. |
| `message` | Optional customer message, up to 2,000 characters. |

The response is `201 Created` with `{ "data": { "id": "<uuid>" } }`. A retry of the same submission returns the same receipt with `200 OK`, even if the service has since been unpublished. Reusing the submission key with different details returns `409 Conflict`. A new enquiry with an unknown or unpublished service returns `422` with the code `service_unavailable`. Other validation failures return `422` with the code `invalid_enquiry`. The endpoint returns `400` for invalid JSON or an invalid key, `413` for oversized bodies, `415` for unsupported content type or encoding, and `429` when rate limited.

Enquiry review is an internal operator function described in the [local setup](../README.md#review-enquiries). Contact details are omitted from the API receipt.

## Request and response policy

- Validate path parameters, query and body with Zod. Use allowlists for fields, filters and sort options. Enforce supported content types and body limits, then map approved attributes into service inputs and response DTOs.
- Use `data` for a successful resource result and `data` plus `page` metadata for lists where pagination is needed. Use `201 Created` with a resource location when applicable and `204 No Content` for operations with no response body.
- Prefer bounded cursor pagination and deterministic ordering with the resource ID as a tiebreaker. A cursor is valid for its sort, filter and access scope. Document the default order, page bounds, supported filters and search fields per list. Apply authorization filters before pagination, search and count. Design indexes from real query patterns and use totals only where required.
- Centralize errors as `application/problem+json` with standard problem fields, a stable application code, request ID, and field details for safe validation errors. Use `400` for malformed requests, `401` for required or invalid authentication, `403` for forbidden actions, `404` for absent resources or when the resource visibility policy conceals them, `409` for state conflicts, `422` for validated request content that fails field or business constraints, and `429` for rate limits. Honor applicable response headers and keep provider details, SQL, stack traces, and sensitive identifiers out of client errors. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)
- For an approved retryable mutation that requires idempotency, document key scope, payload matching, concurrent requests, expiry and the replay response. Store the deduplication result atomically with the mutation when both are database-owned. For external side effects, reconcile against the provider and use its supported idempotency guarantees.
- Record endpoint auth requirements, headers, status codes, schema, examples, side effects and failure cases in OpenAPI. Check consistency between the contract and actual endpoint tests before release. Publish breaking contract changes under a new version with an approved migration window. [OpenAPI 3.1 specification](https://spec.openapis.org/oas/v3.1.2.html)
