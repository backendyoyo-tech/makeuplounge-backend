# Makeup Lounge frontend integration

Use this guide to build and connect the separate public website and admin frontend. Share this guide with the [API reference](API_DOCUMENTATION.md) for endpoint examples and error codes, and [openapi.json](openapi.json) for Postman or client generation. The running backend serves the same OpenAPI contract at `GET /openapi.json` when `ENABLE_API_DOCS=true`.

## Connect the frontend

Run `npm.cmd run dev` from the backend workspace. The local API base URL is `http://127.0.0.1:3000`. Check `GET /health/ready` before testing database-backed screens.

When importing the OpenAPI file into Postman, set the collection's base URL to that backend address or to the deployed API origin.

For a separate frontend on `http://127.0.0.1:5173`, set the following on the **backend** and restart it. Use the actual frontend port if it differs.

```dotenv
CORS_ORIGINS=http://127.0.0.1:5173
ADMIN_ORIGIN=http://127.0.0.1:5173
ENABLE_API_DOCS=true
```

- The browser needs only the API base URL. Keep database connections, migration credentials, and operator secrets on the server.
- `CORS_ORIGINS` lists exact public website origins separated by commas. `ADMIN_ORIGIN` allows one exact admin origin, including the scheme and port, and requires an admin database connection.
- Use credentials on admin requests and credential-free requests for public content and customer forms. On local development use the same hostname, for example `127.0.0.1`, on both ports. For deployment, use HTTPS and serve the admin and its API from the same origin through a reverse proxy, or use same-site HTTPS origins. The session uses a Strict SameSite cookie. [MDN Fetch credentials](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch#including_credentials)

## Public website

Fetch `GET /api/v1/pages/{page}` for public page copy and media. Each successful response has `data.page`, `data.content`, and `data.publishedAt`. The Home response has a separate `data.featuredServices` array in the editor's chosen order. A `404 page_not_published` means the page has no public revision. Optional content sections can be omitted. Render them only when present.

| Page key | Use on the website |
| --- | --- |
| `home` | Read `heading`, `heroIntro`, `heroImage`, `brandIntroduction`, `bridalShowcase`, `reasons`, `instagramProfile`, `instagramPreview`, and `appointmentLabel`. Use the resolved `featuredServices` array for service cards. |
| `our-services` | Read `heading`, `introduction`, and `appointmentLabel`. Fetch the actual service cards and prices from the catalogue. |
| `bridal-groom` | Read `bridalMakeup`, `groomLooks`, `portfolio`, `transformations`, and `appointmentLabel`. Use the catalogue to render bridal and groom service options. |
| `our-artists` | Render `artists` with name, photo, expertise, introduction, and specializations where present. |
| `gallery` | Render `items` grouped by `bridal`, `party`, `transformation`, or `groom`. Each item has a title and a photo, a reel, or both. Optional fields include description, before photo, and reel caption or poster. |
| `contact` | Read `brandAssociation`, `address`, `mapUrl`, `phone`, `email`, and `websiteUrl`. Keep the general contact form and appointment enquiry distinct. |

Page schemas are defined in [site content validation](../src/modules/site-content/schema.ts) and exposed as `WebsitePage_*` schemas in OpenAPI. A photo object is `{ url, alt }`. A reel is `{ url, caption?, poster? }`. Resolve relative media URLs against the API origin, preserve approved HTTPS links, and render editor-provided text as text.

### Catalogue and appointment CTA

`GET /api/v1/services` returns `{ data, page: { nextCursor } }` for published services. Pass `nextCursor` as `after` until it is null. Keep `q`, `category`, and the page size consistent across requests. Default `limit` is 24 and maximum is 100. Categories are `bridal`, `side-bride`, `pre-bride`, `groom`, `pre-groom`, and `other`. Existing entries can have no category.

- Render `price.amount` and `price.currency` when `price` exists. Amounts are decimal strings. A price of `"0"` is present and valid.
- Render each `variants[]` option with its label and price. A breakdown row uses the currency of that variant's price. Keep service and variant slugs when a customer chooses an option. Hide the price area only when both a price and variants are absent.
- `POST /api/v1/appointment-enquiries` takes `name`, an `email` or `phone`, the page's `sourcePage`, and optional `message`, `serviceSlug`, and `serviceVariant`. Use the service's `slug` and the chosen variant's `slug`. A variant requires a service. The API can return `422 service_unavailable` if publication or options changed after the form opened.
- `POST /api/v1/contact-queries` takes `name`, an `email` or `phone`, `subject`, and `message`. Use it for general questions and show a separate confirmation.

For either form send JSON with an `Idempotency-Key` containing a version 4 UUID. Generate one per intentional submission and keep it with the unchanged payload through network retries. A first submission returns `201`; a replay returns `200` with the same `data.id`. With `409`, check that the same key is paired with the original payload, or use a fresh key for a deliberately changed submission. Confirm receipt to the visitor and explain that staff will follow up. Appointment receipt is an enquiry acknowledgement. Staff handle booking confirmation.

Example appointment from a service card:

```http
POST /api/v1/appointment-enquiries
Content-Type: application/json
Idempotency-Key: 4eef7be7-358f-4861-8bea-3441537f72fd
```

```json
{
  "name": "Sample Customer",
  "email": "customer@example.com",
  "sourcePage": "our-services",
  "serviceSlug": "bridal-wedding-reception",
  "serviceVariant": "airbrush"
}
```

The sample UUID illustrates the header format. Generate a fresh UUID for an actual submission.

## Admin frontend

Use the API prefix `/api/v1/admin`. Staff access is enabled when `ADMIN_DATABASE_URL` and `ADMIN_ORIGIN` are configured on the backend. An operator provisions accounts using `npm run admin:provision`. See [admin API setup](../README.md#configure-the-admin-api).

### Sign-in and session handling

1. Send `POST /login` with JSON `{ "email": "...", "password": "..." }` and `credentials: "include"`. A successful response contains `{ "data": { "email": "...", "csrf": "..." } }`. The browser stores the HttpOnly session cookie.
2. Call `GET /session` on page reload to restore the account and CSRF token. Store the CSRF token in memory. A `401` should open your sign-in screen.
3. Send `credentials: "include"` for all admin calls. On authenticated writes send the `X-CSRF-Token` header. The browser's Origin must match `ADMIN_ORIGIN`. A `403 invalid_csrf_token` should prompt a fresh session check. A `403 invalid_admin_origin` points to the configured frontend origin.
4. Send `POST /logout` with the CSRF header and credentials. On `204`, clear your in-memory account data and return to sign-in. Sessions have an eight-hour absolute lifetime.

The browser supplies the Origin and cookie headers. For a cross-origin private image or reel preview use `crossorigin="use-credentials"`, or fetch with credentials and create a preview from the returned bytes. [MDN media CORS attribute](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/crossorigin)

### Admin screens and operations

All paths below are relative to `/api/v1/admin`.

| Screen | Endpoint | Contract |
| --- | --- | --- |
| Website page editor | `GET /pages/{page}` | Read `data.draft`, `version`, `publishedAt`, `updatedAt`, `updatedBy`, `label`, and the page's `schema`. A draft can be null. |
| Save, publish, unpublish | `PUT /pages/{page}` | Send `{action, version, content}` with `save` or `publish`, or send `{action: "unpublish", version}`. Update the client revision from the response. On `409 page_changed`, reload the page and let the user reconcile their edits. |
| Catalogue list and editor | `GET /catalogue`, `PUT /catalogue/{slug}` | The list includes both published and draft records, supported `categories`, and `variantSchema`. Save a full service with a matching `slug`, `name`, `description`, `published`, optional `category`, and either `price` or `variants`. Omitted pricing or category fields clear those values. |
| Appointment inbox | `GET /enquiries` | Read newest first. Display the contact details, source page, linked service or saved slug, and saved `serviceVariantLabel` when present. Staff follow up manually. |
| General contact inbox | `GET /contact-queries`, `PUT /contact-queries/{id}` | The list includes `subject`, `message`, contact details, and `resolvedAt`. Send `{ "resolved": true }` to resolve or `false` to reopen. The write returns `204`. |
| Gallery and page media | `POST /media/photo`, `POST /media/reel`, `GET /media/{id}` | Upload a file and store the returned relative URL in a page field. Use the private GET for previews. |

Admin lists return up to 20 records and a `page.nextCursor`. Use its value as `after` for the next page and stop at null.

### Page editing details

Saving a draft leaves the published revision available. Publishing updates the draft and public snapshot together. Unpublishing removes public access to that page and retains the draft. A save may omit top-level fields. For publish, provide a heading and complete the nested entries you include. Media entries in gallery and bridal portfolios need a photo or a reel, and photos need alternative text. Before publishing Home, choose unique slugs for published services.

Use the returned schema's field titles and `x-media-kind` values to label inputs and show the correct upload control. A stale revision response should keep local form edits available for comparison. Validation errors can carry `errors: [{ path, message }]`, such as `items.0.photo.alt` or `_form` for a form-level rule.

### Upload and preview media

Send the file as the raw body. Supported types are JPEG, PNG, or WebP up to 10 MiB for photos, and MP4 or WebM up to 80 MiB for reels. A browser can send a File directly and provide the length. Keep the MIME type from the chooser and surface the API error if a format is unsupported.

```js
const response = await fetch(new URL("/api/v1/admin/media/photo", API_BASE), {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": file.type, "X-CSRF-Token": csrf },
  body: file,
});
// On 201, store the returned data.url in the page's photo field.
```

The response contains `data.id`, `url`, `kind`, `mimeType`, and `bytes`. Save a photo as `{ url: data.url, alt: "..." }` or a reel as `{ url: data.url }` with optional caption and cover. Preview using `/api/v1/admin/media/{id}` before publish. Public playback uses the returned `/media/{id}` URL while a published page references it. Both media read routes support byte ranges.

## Handling responses

Success responses use `data` and optionally `page` or editor metadata. Handle `204` before attempting to parse JSON. API errors use `application/problem+json` with `status`, `code`, `detail`, and `requestId`. Use `code` for branches and `requestId` for support.

| Status | Frontend behavior |
| --- | --- |
| `400`, `415`, `422` | Check the body, fields, content type, and submission key. Show validation errors beside matching fields when available. |
| `401`, `403` | Restore or request sign-in for `401`. For `403` check the CSRF token and configured origin. |
| `404` | Render the unpublished or unavailable state for pages and media. |
| `409` | Reload an admin editor after a revision conflict. Check the form's submission key after a duplicate-key conflict. |
| `411`, `413` | Select a supported file and stay inside the upload limit. |
| `429` | Respect `Retry-After` and give the user a retry state. |
| `500`, `503` | Show a recoverable error and retain the user's input where safe. |

## Integration checks

- Fetch all page keys and exercise the unpublished state. Confirm published updates appear after a page is reloaded.
- Render catalogue options accurately. Enquire from a package and verify the source page, service, and option in the appointment inbox.
- Retry the same submission and confirm that the receipt ID and inbox record remain the same.
- Sign in, reload the admin frontend, save a draft, publish it, and sign out. Confirm that protected reads return `401` after logout.
- Upload a photo and reel. Verify private preview, publication, and public playback.
- Submit a contact query, resolve it in the staff inbox, and reopen it.
