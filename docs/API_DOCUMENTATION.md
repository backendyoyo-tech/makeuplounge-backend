# Makeup Lounge API reference

Use this reference for endpoint behavior and copyable request and response examples. Import [openapi.json](openapi.json) into Postman or an OpenAPI client generator. The [frontend handoff](FRONTEND_HANDOFF.md) covers browser setup and screen-by-screen integration.

## Endpoint index

| Method and path | Access | Success |
| --- | --- | --- |
| `GET /health/live` | Public | `200` process is live |
| `GET /health/ready` | Public | `200` database access is ready |
| `GET /openapi.json` | Enabled by configuration | `200` OpenAPI JSON |
| `GET /docs/` | Enabled by configuration | `200` Swagger UI HTML |
| `GET /api/v1/pages/{page}` | Public | `200` published page |
| `GET /api/v1/services` | Public | `200` catalogue page |
| `POST /api/v1/appointment-enquiries` | Public, submission key | `201` new, `200` replay |
| `POST /api/v1/contact-queries` | Public, submission key | `201` new, `200` replay |
| `GET /media/{id}` | Published media | `200` full file, `206` range, `304` unchanged |
| `POST /api/v1/admin/login` | Configured Origin | `200` session |
| `GET /api/v1/admin/session` | Admin session | `200` session |
| `POST /api/v1/admin/logout` | Admin write | `204` signed out |
| `GET /api/v1/admin/pages/{page}` | Admin session | `200` editor data |
| `PUT /api/v1/admin/pages/{page}` | Admin write | `200` new revision |
| `GET /api/v1/admin/catalogue` | Admin session | `200` catalogue and editor metadata |
| `PUT /api/v1/admin/catalogue/{slug}` | Admin write | `200` service saved |
| `GET /api/v1/admin/enquiries` | Admin session | `200` appointment inbox |
| `GET /api/v1/admin/contact-queries` | Admin session | `200` contact inbox |
| `PUT /api/v1/admin/contact-queries/{id}` | Admin write | `204` resolution processed |
| `POST /api/v1/admin/media/{kind}` | Admin write | `201` uploaded file receipt |
| `GET /api/v1/admin/media/{id}` | Admin session | `200` private file, `206` range, `304` unchanged |

The upload and private preview operations share one templated path in OpenAPI. Send `photo` or `reel` for the upload and a file UUID for the preview.

## Shared conventions

- Local base URL is `http://127.0.0.1:3000` by default. Use the deployment's backend origin elsewhere. Paths are relative to that origin. Public cross-origin browser calls require the website's origin in `CORS_ORIGINS`. The admin API uses its own CORS and cookie rules.
- Send `Content-Type: application/json` and uncompressed UTF-8 JSON for JSON request bodies. Each endpoint lists its size limit. Omit optional values where the request schema expects an absent field. JSON write schemas reject unknown fields. Bodyless requests in this reference need no `Content-Type`.
- Resource responses use `data` and lists add `page.nextCursor`. Read this cursor as an opaque string, send it as `after`, and stop when it is `null`. Dates are ISO 8601 strings in UTC. Successful `204` responses have an empty body.
- `X-Request-Id` identifies the server request. The JSON `requestId` on an error matches the header. Inspect `Content-Type` before reading responses that may return JSON errors or binary media.
- GET routes also handle HEAD, which returns headers without the response body. Approved cross-origin preflights use `OPTIONS` and return `204`. Public CORS permits the `Content-Type` and `Idempotency-Key` request headers. Admin CORS permits `Content-Type`, `X-CSRF-Token` and `Range`. Both expose `X-Request-Id` and `Retry-After`. Admin CORS also exposes `Content-Range` and `Accept-Ranges`.

### Shared error response

```json
{
  "type": "about:blank",
  "title": "Unprocessable Entity",
  "status": 422,
  "code": "invalid_enquiry",
  "detail": "Check the enquiry fields and provide an email or phone number.",
  "requestId": "f9eef017-c4a0-4939-b88d-a180cfaa6eb8",
  "errors": [
    { "path": "_form", "message": "Enter an email address or a phone number." }
  ]
}
```

Errors use `application/problem+json`. Branch on `code` and use `detail` for the top-level message. `errors` is optional. Its paths use dot notation such as `items.0.photo.alt` or `_form`. Shared errors apply alongside the endpoint-specific ones below.

| Status | Code | Handling |
| --- | --- | --- |
| `400` | `invalid_json`, `invalid_request_body` | Correct malformed, incomplete, or mismatched JSON request bodies. |
| `404` | `route_not_found` | Check the path, method and API configuration. |
| `413` | `request_too_large` | Reduce the JSON body to the endpoint's limit. |
| `415` | `unsupported_encoding` | Send an uncompressed UTF-8 JSON body. |
| `429` | `rate_limited` | Honor `Retry-After` in seconds. The general default is 120 requests per minute per client, with health probes outside that limiter. Each public form also defaults to 12 requests per 15 minutes per client. Sign-in has its own limit of 8 requests per 15 minutes per client. |
| `500` | `internal_error` | Preserve user input when appropriate and retain the request ID for support. |

## Health and documentation

| Request | Response |
| --- | --- |
| `GET /health/live` | `200` `{"status":"ok"}` when the process serves HTTP. |
| `GET /health/ready` | `200` `{"status":"ok"}` when PostgreSQL and schema access are ready. `503` `{"status":"unavailable"}` while readiness fails. This `503` is JSON with a `status` field. |
| `GET /openapi.json` | `200` JSON with `openapi`, `info`, `servers`, `paths` and `components`. |
| `GET /docs/` | `200` `text/html` and supporting Swagger assets under `/docs/`. Swagger loads `/openapi.json`. |

Health probes take no body or query parameters. Query parameters return `400 invalid_query`. Health responses use `Cache-Control: no-store`. Set `ENABLE_API_DOCS=true` on the backend for the two documentation routes. When disabled, they return `404 route_not_found`.

## Website pages

### GET /api/v1/pages/{page}

Replace `{page}` with one of the six keys below. No request body or documented query parameters. A published page returns `200`. An unrecognized key or a page without published content returns `404 page_not_published`.

Example `GET /api/v1/pages/home` response:

```json
{
  "data": {
    "page": "home",
    "content": {
      "heading": "Makeup Lounge",
      "heroIntro": "Makeup for your special moments.",
      "heroImage": {
        "url": "/media/f9eef017-c4a0-4939-b88d-a180cfaa6eb8",
        "alt": "Bridal makeup portrait"
      },
      "featuredServiceSlugs": ["bridal-wedding-reception"],
      "appointmentLabel": "Book an appointment"
    },
    "featuredServices": [
      {
        "slug": "bridal-wedding-reception",
        "name": "Bridal Wedding and Reception",
        "description": "Makeup for wedding and reception events.",
        "category": "bridal"
      }
    ],
    "publishedAt": "2026-12-21T10:00:00.000Z"
  }
}
```

Every response includes `page`, `content` and `publishedAt`. Home also returns `featuredServices` as an array of published [catalogue service objects](#service-catalogue) in the editor's selected order. The array can be empty.

| Page key | `content` fields besides the required `heading` |
| --- | --- |
| `home` | `heroIntro`, `heroImage` (photo), `brandIntroduction`, `featuredServiceSlugs` (up to 12 unique slugs), `bridalShowcase` (up to 20 photos), `reasons` (up to 12 `{title, description}` entries), `instagramProfile`, `instagramPreview` (up to 12 `{postUrl, photo}` entries), `appointmentLabel`. Instagram preview is editor-managed. |
| `our-services` | `introduction`, `appointmentLabel`. Use `GET /api/v1/services` for service cards and their prices. |
| `bridal-groom` | `bridalMakeup`, `groomLooks`, `portfolio` and `transformations` (up to 24 look objects each), `appointmentLabel`. |
| `our-artists` | `artists` (up to 40 profiles). Each profile has `name` and `photo`, with optional `expertise`, `introduction` and up to 20 `specializations` strings. |
| `gallery` | `items` (up to 60 look objects). Each item adds a required `category` of `bridal`, `party`, `transformation` or `groom`. |
| `contact` | `brandAssociation`, `address`, `mapUrl`, `phone`, `email`, `websiteUrl`, `appointmentLabel`. Use the contact form or appointment form endpoint according to the selected action. |

- A photo is `{ "url": "...", "alt": "..." }`. A reel has `url` and optionally `caption` and `poster` (photo). A look has `title` and at least one of `photo` or `reel`, with optional `description` and `beforePhoto`.
- Store uploaded media URLs as returned. Resolve relative `/media/{id}` against the API origin. Valid external URLs use HTTPS with a domain hostname, no embedded credentials and up to 2,048 characters. Instagram fields accept `instagram.com` or `www.instagram.com`. Render content as text.
- Titles, names, captions, alt text and specialization labels allow up to 160 characters. Descriptive copy allows up to 2,400. `appointmentLabel` allows up to 80 characters. Contact `phone` and `email` allow up to 40 and 254 characters respectively. Optional fields may be omitted, with exact per-page shapes in `WebsitePage_*` schemas in [OpenAPI](openapi.json).

## Service catalogue

### GET /api/v1/services

No request body. Results include only published services, ordered by `slug` ascending.

| Query | Accepted values |
| --- | --- |
| `limit` | Integer from 1 to 100. Defaults to 24. |
| `after` | `page.nextCursor` from the previous response. Keep the same search and category. |
| `q` | 1–100 characters after trimming. Literal, case-insensitive search over name and description. |
| `category` | `bridal`, `side-bride`, `pre-bride`, `groom`, `pre-groom` or `other`. Omit to include all categories and uncategorized records. |

Example request `GET /api/v1/services?category=bridal&limit=24`. Example `200` response with illustrative pricing:

```json
{
  "data": [
    {
      "slug": "bridal-wedding-reception",
      "name": "Bridal Wedding and Reception",
      "description": "Makeup for wedding and reception events.",
      "category": "bridal",
      "variants": [
        {
          "slug": "airbrush",
          "label": "Airbrush",
          "price": { "amount": "20000", "currency": "INR" },
          "breakdown": [{ "label": "Wedding makeup", "amount": "20000" }]
        }
      ]
    }
  ],
  "page": { "nextCursor": null }
}
```

Each record has `slug`, `name` and `description`. `category` may be absent. A fixed-price service has `price` at service level. An option-priced service has `variants`. An unpriced service omits both. Use decimal-string `amount` with a three-letter uppercase `currency`. Each breakdown row uses its option's currency. Treat `"0"` as an available price. Send the selected service `slug` and optional option `slug` when opening an appointment enquiry. Invalid filters, page size, or unknown query parameters return `400 invalid_catalogue_query`.

## Public forms

For both forms, send `Content-Type: application/json` and `Idempotency-Key: <random UUID v4>`. Maximum body is 16 KiB per form. Use a fresh key for a new submission and keep the key with the same payload through retries. The two forms have independent submission keys. The response exposes a receipt UUID. `201` means accepted for staff follow-up and `200` means the same submission was already accepted.

Both forms require `name` with 1–100 characters after trimming, plus at least one of `email` or `phone`. Email accepts up to 254 characters after trimming. Phone accepts up to 40 characters, 7–15 digits and optional common formatting. Omit blank optional inputs.

### Appointment enquiry

`POST /api/v1/appointment-enquiries`

Send `sourcePage` using the [page key](#website-pages) for the CTA's page. Send optional `serviceSlug` for a published service and `serviceVariant` for a selected option under that service. A variant requires a service. Both slugs are up to 100 characters and use lowercase letters, digits and single separating hyphens. Optional `message` is 1–2,000 characters after trimming. Staff confirm appointments after review.

```json
{
  "name": "Sample Customer",
  "email": "customer@example.com",
  "sourcePage": "our-services",
  "serviceSlug": "bridal-wedding-reception",
  "serviceVariant": "airbrush",
  "message": "Please contact me about wedding makeup availability."
}
```

### POST /api/v1/contact-queries

Send `subject` (1–140 characters after trimming) and `message` (1–2,000), along with the contact fields above. Staff review submissions in the general contact inbox.

```json
{
  "name": "Sample Customer",
  "phone": "+91 90000 00000",
  "subject": "Studio location",
  "message": "Where can I find the studio entrance?"
}
```

### Public form responses

Both endpoints return `201` for the first submission and `200` with the same receipt on a matching replay.

```json
{
  "data": { "id": "4eef7be7-358f-4861-8bea-3441537f72fd" }
}
```

| Status | Code | Applies to |
| --- | --- | --- |
| `400` | `invalid_idempotency_key` | Both forms. Missing or invalid UUID v4 header. |
| `409` | `enquiry_submission_conflict` | Appointment. The key already identifies a different submission. |
| `409` | `contact_query_conflict` | Contact. The key already identifies a different submission. |
| `415` | `unsupported_media_type` | Both forms. Send JSON with the required content type. |
| `422` | `invalid_enquiry` | Appointment. Field validation failed. |
| `422` | `service_unavailable` | Appointment. Refresh catalogue options and let the customer select an available service or option. A previously accepted submission can still replay after a service changes. |
| `422` | `invalid_contact_query` | Contact. Field validation failed. |


## Media retrieval

### GET /media/{id}

`{id}` is a version 4 UUID from an upload. The asset must be referenced by at least one published page. Public media uses `Cache-Control: public, no-cache` and permits cross-origin embedding. An uploaded asset used only in drafts is available through admin preview.

### GET /api/v1/admin/media/{id}

Requires an [admin session](#admin-authentication). The ID is the same UUID returned by upload. The response supports draft previews before a page is published and uses `Cache-Control: no-store`. For a cross-origin browser preview send credentials as described in the [frontend handoff](FRONTEND_HANDOFF.md#sign-in-and-session-handling).

Both reads take no JSON body. Optional `Range: bytes=0-1023` requests partial content. Browsers generally manage these range requests during playback.

| Response | Body and headers |
| --- | --- |
| `200 OK` | Full binary body. `Content-Type` matches the stored MIME type and `Accept-Ranges: bytes` indicates range support. |
| `206 Partial Content` | Requested bytes with a `Content-Range` such as `bytes 0-1023/48256`. |
| `304 Not Modified` | Empty body for a matching conditional request. |
| `404 media_not_found` | Invalid or unavailable ID, or the file is missing. For public requests, the media must be published through a page. |
| `416 invalid_media_range` | The requested byte range is unsatisfiable. |

## Admin authentication

Admin API paths start with `/api/v1/admin`. The backend mounts them when `ADMIN_DATABASE_URL` and `ADMIN_ORIGIN` are configured. Use [admin setup](../README.md#configure-the-admin-api) for staff account provisioning. The browser uses an HttpOnly, SameSite=Strict session cookie, which lasts eight hours. The cookie is `__Host-makeuplounge-admin` with Secure for HTTPS admin origin and `makeuplounge-admin` for local HTTP.

- Use `credentials: "include"` for sign-in and all admin requests. Admin CORS allows credentials from the exact configured admin origin. Use same-site origins for a separately served browser frontend so the cookie can accompany requests.
- Admin writes require the browser's `Origin` to match `ADMIN_ORIGIN` exactly. Send `X-CSRF-Token` for authenticated writes. Sign-in requires Origin and JSON. The browser supplies Origin and Cookie automatically.
- Store the `csrf` value returned by login or session in memory. Admin responses use `Cache-Control: no-store`. Protected requests can return `401 admin_sign_in_required`. Writes can return `403 invalid_admin_origin` or `403 invalid_csrf_token`. Restore the session or direct the user to sign in as appropriate.

### POST /api/v1/admin/login

Send JSON up to 4 KiB. `email` is a valid email up to 254 characters, trimmed and lowercased. `password` is 1–256 characters. Use credentials issued by the backend operator. Example payload:

```json
{
  "email": "editor@example.com",
  "password": "<operator-issued-password>"
}
```

Success is `200` with a `Set-Cookie` header and the session response below. Invalid credentials or invalid login fields return `401 invalid_credentials`.

### GET /api/v1/admin/session

Send the session cookie. There is no request body. The `200` body for this read and for successful login has the same shape. The example CSRF value is illustrative.

```json
{
  "data": {
    "email": "editor@example.com",
    "csrf": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

### POST /api/v1/admin/logout

Send the session cookie, matching Origin and `X-CSRF-Token` with no request body. Success is `204` and the `Set-Cookie` header clears the revoked session. Clear the local session state before returning to sign-in.

## Admin page editor

### GET /api/v1/admin/pages/{page}

Send the session cookie and one of the six [page keys](#website-pages). There is no request body. Success is `200`. `draft`, `publishedAt` and `updatedBy` are nullable. `schema` is the publishable JSON Schema for the selected page, including UI field titles and `x-media-kind` hints on media URLs. See `WebsitePage_*` in [OpenAPI](openapi.json) for complete field schemas. Example response with the `schema` value abbreviated:

```json
{
  "data": {
    "version": 3,
    "draft": { "heading": "Our Services", "introduction": "Explore our makeup services." },
    "publishedAt": null,
    "updatedAt": "2026-12-21T10:00:00.000Z",
    "updatedBy": "editor@example.com",
    "label": "Our Services",
    "schema": { "type": "object", "required": ["heading"] }
  }
}
```

Unknown page keys return `404 unknown_page`.

### PUT /api/v1/admin/pages/{page}

Send admin write headers and JSON up to 512 KiB. Send the editor's current `version` from GET or the last successful write. For `save` and `publish`, send the full desired `content` object. Saving may omit top-level fields and preserves the published snapshot. Publishing requires `heading` and valid included entries. Publishing Home with featured services requires their slugs to be currently published. Referenced uploaded assets must exist and match the field's media kind for both save and publish. Each successful operation increments the version.

Example publish request for `our-services`:

```json
{
  "action": "publish",
  "version": 3,
  "content": {
    "heading": "Our Services",
    "introduction": "Explore our makeup services.",
    "appointmentLabel": "Book an appointment"
  }
}
```

Change `action` to `save` to save a draft. To unpublish and retain the draft, send `{"action":"unpublish","version":4}` using the latest version. The `200` response contains these editor fields:

```json
{
  "data": {
    "version": 4,
    "draft": {
      "heading": "Our Services",
      "introduction": "Explore our makeup services.",
      "appointmentLabel": "Book an appointment"
    },
    "publishedAt": "2026-12-21T10:05:00.000Z",
    "updatedAt": "2026-12-21T10:05:00.000Z",
    "updatedBy": "editor@example.com"
  }
}
```

| Status | Code | Meaning |
| --- | --- | --- |
| `404` | `unknown_page` | The key does not identify a supported page. |
| `409` | `page_changed` | A newer revision exists. Reload, preserve the editor's input and let them reconcile edits. |
| `422` | `invalid_page_change` | Invalid action, version or request shape. |
| `422` | `invalid_page_content` | A page field failed validation. |
| `422` | `invalid_featured_services` | One or more featured service slugs are unavailable for publishing. |
| `422` | `invalid_page_media` | An uploaded media reference is missing or has the wrong media kind. |

## Admin catalogue

### GET /api/v1/admin/catalogue

Send the session cookie. Use optional `after` with the previous `nextCursor`. This list returns up to 20 records ordered by slug, including unpublished services. The `200` body has service objects with `published`, the `page` cursor, the supported `categories` and the option editor `variantSchema`. The `variantSchema` value is abbreviated here:

```json
{
  "data": [
    {
      "slug": "studio-consultation",
      "name": "Studio Consultation",
      "description": "Discuss the desired look with an artist.",
      "category": "other",
      "published": false
    }
  ],
  "page": { "nextCursor": null },
  "categories": ["bridal", "side-bride", "pre-bride", "groom", "pre-groom", "other"],
  "variantSchema": { "type": "array", "minItems": 1, "maxItems": 20 }
}
```

Invalid or unsupported query parameters return `400 invalid_cursor`. The public catalogue describes the shared service fields and money format.

### PUT /api/v1/admin/catalogue/{slug}

Send admin write headers and JSON up to 512 KiB. The slug in the body must match the path. This creates or replaces the service at that slug and returns `200` for either operation. Required fields are `slug`, `name` (1–120 characters), `description` (1–2,000) and `published` (boolean). Optional fields are `category` and either `price` or `variants`. Omit optional values to clear them, and set `published: false` to remove the service from public listings.

- The service and option slugs allow up to 100 characters with lowercase letters, digits and single separating hyphens.
- Amounts are non-negative decimal strings with up to 10 digits before the decimal point and up to four after it. Leading zeros are disallowed except for zero itself. Currency uses three uppercase letters.
- `variants` takes 1–20 unique option slugs. Each option requires `slug`, `label` (1–120 characters) and `price`, with up to 30 optional `breakdown` rows. Each row has `label` (1–120) and `amount`. Get the full variant schema from the list response or [OpenAPI](openapi.json).

Example request to `PUT /api/v1/admin/catalogue/studio-consultation`:

```json
{
  "slug": "studio-consultation",
  "name": "Studio Consultation",
  "description": "Discuss the desired look with an artist.",
  "category": "other",
  "price": { "amount": "1500", "currency": "INR" },
  "published": true
}
```

```json
{
  "data": { "slug": "studio-consultation", "name": "Studio Consultation", "published": true }
}
```

Invalid fields return `422 invalid_service`. A path/body slug mismatch returns `422 service_slug_mismatch`.

## Admin inboxes

Both list endpoints require the session cookie, return up to 20 records newest first, and accept only the optional `after` query with the UUID cursor from the previous page. Ties use ID descending. Invalid or unsupported query parameters return `400 invalid_cursor`.

### GET /api/v1/admin/enquiries

Returns the appointment enquiry list. `email`, `phone`, `serviceSlug`, `serviceVariant`, `serviceVariantLabel`, `service` and `message` may be `null`. Display the stored option label and source page for follow-up. Example `200`:

```json
{
  "data": [
    {
      "id": "4eef7be7-358f-4861-8bea-3441537f72fd",
      "name": "Sample Customer",
      "email": "customer@example.com",
      "phone": null,
      "sourcePage": "our-services",
      "serviceSlug": "bridal-wedding-reception",
      "serviceVariant": "airbrush",
      "serviceVariantLabel": "Airbrush",
      "service": { "name": "Bridal Wedding and Reception" },
      "message": "Please contact me about wedding makeup availability.",
      "createdAt": "2026-12-21T11:00:00.000Z"
    }
  ],
  "page": { "nextCursor": null }
}
```

### GET /api/v1/admin/contact-queries

Returns the general contact inbox. `email` and `phone` are nullable. `resolvedAt` is `null` while the query is open. Example `200`:

```json
{
  "data": [
    {
      "id": "fb4ef6cb-d0b3-4bbb-80c0-e4321d43b531",
      "name": "Sample Customer",
      "email": null,
      "phone": "+91 90000 00000",
      "subject": "Studio location",
      "message": "Where can I find the studio entrance?",
      "createdAt": "2026-12-21T11:05:00.000Z",
      "resolvedAt": null
    }
  ],
  "page": { "nextCursor": null }
}
```

### PUT /api/v1/admin/contact-queries/{id}

Send admin write headers and JSON up to 2 KiB. Use the UUID from the inbox. Send `{"resolved":true}` to resolve or `{"resolved":false}` to reopen. Success returns `204` with an empty body. Repeating the same state change or supplying a valid UUID that matches no row also returns `204`. Reload the list to get the updated `resolvedAt`. An invalid UUID or payload returns `422 invalid_contact_query_status`.

## Admin media uploads

### POST /api/v1/admin/media/{kind}

Send admin write headers with `{kind}` set to `photo` or `reel`. Send the raw file bytes as the body with the file's MIME type as `Content-Type` and a known `Content-Length`. Browsers supply the length for a File body. Use no multipart wrapper, JSON encoding or compression.

| Kind | Content types | Maximum size |
| --- | --- | --- |
| `photo` | `image/jpeg`, `image/png`, `image/webp` | 10 MiB (10,485,760 bytes) |
| `reel` | `video/mp4`, `video/webm` | 80 MiB (83,886,080 bytes) |

Example `201` for a photo. A reel returns the same fields with `kind: "reel"` and its MIME type.

```json
{
  "data": {
    "id": "f9eef017-c4a0-4939-b88d-a180cfaa6eb8",
    "kind": "photo",
    "bytes": 48256,
    "mimeType": "image/webp",
    "url": "/media/f9eef017-c4a0-4939-b88d-a180cfaa6eb8"
  }
}
```

Store `data.url` in a photo or reel field. Preview using `GET /api/v1/admin/media/{id}`, then publish the referencing page to make the returned `url` public.

| Status | Code | Meaning |
| --- | --- | --- |
| `411` | `upload_length_required` | The file requires a known content length. |
| `413` | `upload_too_large` | The upload exceeds the allowed or declared size. |
| `415` | `unsupported_upload_type` | Invalid MIME type for this kind or unsupported content encoding. |
| `422` | `unknown_media_kind` | Use `photo` or `reel` as the target. |
| `422` | `empty_upload` | Choose a non-empty file. |
| `422` | `invalid_media_file` | The file content or size does not match the request. |

## Keeping the contract current

Run `npm.cmd run docs:openapi` after updating the API contract. The HTTP test suite checks that the exported [openapi.json](openapi.json) matches the JSON served by `GET /openapi.json`. Update this reference and the frontend handoff when the API behavior changes.
