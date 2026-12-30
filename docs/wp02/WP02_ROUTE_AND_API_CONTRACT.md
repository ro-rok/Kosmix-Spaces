# WP02 route and API contract

## Public routes

All are served by the single-page app. Addresses that existed in production keep working.

| Route | Page | Data |
|---|---|---|
| `/` | Home (architectural hall and doorway) | public listings |
| `/explore` | Search and filters; the choices live in the query string | public listings, localities |
| `/spaces/listing/…` | Listing (canonical form). `/spaces/…` also opens | public listings |
| `/request?space=…` | Visit request for one office, or a full enquiry | `POST /public/site-visits`, `POST /public/leads` |
| `/shortlist`, `/compare` | Shortlist and comparison (`/compare` redirects) | browser storage |
| `/find` | Finder | public listings |
| `/meeting-rooms` | Meeting room finder | public listings |
| `/locations`, `/locations/:city` | Places | public listings |
| `/workspaces`, `/workspaces/:kind` | Workspace types | public listings |
| `/gallery`, `/amenities`, `/teams`, `/about`, `/faq` | | public listings where shown |
| `/how-it-works`, `/trust`, `/partners`, `/privacy`, `/terms` | Information | none |
| `/contact` | Direct contact and a short enquiry | `POST /public/leads` |
| `/blog`, `/blog/*` | Journal and articles | `/public/blogs/` |
| anything else | Not found (`noindex`) | |

`/sitemap.xml` and `robots.txt` are unchanged.

## Partner routes

`/partner/login` (`?new=1` to register), `/partner`, `/partner/listings`, `/partner/listings/new`,
`/partner/listings/:id` (`?edit=true`), `/partner/analytics`. All are `noindex`.

## Admin routes (unchanged)

`/admin/login`, `/admin`, `/admin/{analytics,listings,listings/:listingId,partners,localities,leads,visits,blogs,blogs/new,blogs/:blogId/edit}`.

## API calls

Base address: `VITE_API_BASE_URL` + `/api`. No endpoint was added, removed or renamed.

| Caller | Calls |
|---|---|
| Public | `GET /public/listings`, `GET /public/listings/{slug}`, `GET /locations/localities`, `GET /public/blogs/`, `GET /public/blogs/{slug}`, `POST /public/leads`, `POST /public/site-visits`, analytics events |
| Partner account | `POST /partner/auth/register`, `login`, `logout`, `GET /partner/auth/me` |
| Partner listings | `GET /partner/listings`, `GET/PUT /partner/listings/{id}`, `PUT …/offerings/{type}`, `DELETE …/offerings/{type}/photos/{publicId}`, `PUT …/availability`, `POST …/submit`, `POST /partner/listings/submit`, `POST /partner/upload-photo`, `DELETE /partner/delete-photo/{publicId}`, `POST /locations/localities`, `GET /partner/analytics/*` |
| Admin | unchanged, except that leads and visits read `X-Total-Count`, `X-Page`, `X-Page-Size`, `X-Total-Pages`, and the blog collection is called with its trailing slash |

Request bodies worth stating:

- **Enquiry**: a message from the contact page carries no `teamSizeBand`, `budgetBandId` or `spaceType`.
- **Visit**: `listingIds` (database IDs), `preferredSlots[].date` as `YYYY-MM-DD` exactly as chosen,
  `timeWindow`, `visitorCount` 1–500. It is a request, not a booking.
- **Review**: approve `{notes?}`, needs-info `{notes}`, reject `{reason}`.

Deliberately not called: `POST /partner/listings` (there is no server draft), the offering-photo and
hero-photo attach endpoints, and anything for deleting a partner listing or account or resetting a
password, because the server has no supported form of them.

## API contract changes (backend follow-ups)

Compared with the contract at the end of WP01, generated from the application: 128 operations before
and after, none added or removed, no schema added or removed.

| Operation | Change |
|---|---|
| `GET /design-system/preferences/{user_id}` | Needs a bearer token; only the account named. `user_type` query removed |
| `PUT /design-system/preferences/{user_id}` | Same |
| `GET /design-system/config` | `userPreferences` only for the signed-in owner (the token is optional). `user_type` query removed |

Behaviour: `POST /partner/auth/register` answers 422 for a password over 72 bytes. No page of the
application calls the design-system routes.
