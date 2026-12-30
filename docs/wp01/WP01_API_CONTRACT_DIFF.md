# WP01 API contract changes

Compared by generating OpenAPI from the starting commit `a215fc7` and from the final code. **128 operations before, 128 after: none added, none removed.** The raw comparison is `openapi/openapi-diff.txt` in the archive, with both full documents.

## Routes and parameters

| Route | Change | Reason |
| --- | --- | --- |
| `PUT /design-system/config`, `POST …/import`, `POST …/reset`, `GET …/metrics`, `GET …/export` | now require an admin token | anyone could change or dump configuration |
| `GET /public/blogs/`, `GET /public/blogs/{slug}` | typed, allow-listed responses (`PublicBlogPage`, `PublicBlogPost`) | internal fields were public |
| `GET /locations/localities`, `…/localities/search` | allow-listed responses; approved only; other statuses return nothing | reviewer IDs, rejection reasons and unapproved entries were public |
| `POST /admin/premium-listings/{id}/approve` `/needs-info` `/reject` | accept a JSON body `{notes}` / `{reason}`; `notes`/`reason` query no longer required by the schema (a value is still required, either way, for the last two) | the portal sends a body, so these failed |
| Paged routes (public listings and blogs; partner listings; admin leads, visits, listings, blogs, partners; locality search) | `page` and, for blogs, `limit` have upper bounds (10000; 100000 for leads and visits; `limit` 100) | huge values caused server errors |
| Blog searches | `search`, `query`, `city`, `locality` length limits; text is matched literally | pattern injection |

## Request schemas

| Schema | New limits |
| --- | --- |
| `EnquiryLeadCreate` | name 1–120, phone 1–30, short text ≤200, notes ≤5000, listingSlug ≤400, ≤50 localities; `""` email accepted as none |
| `SiteVisitCreate` | 1–20 valid listing IDs, 1–10 slots with a real date not before yesterday, visitorCount 1–500, email ≤254 |
| `PartnerRegisterRequest` | names 1–120, phone 1–30, password 6–128 |
| `SubmitListingRequest` | length limits; offerings are typed (`OfferingInput`, `PhotoInput`) with known keys only |
| `PremiumListingUpdate` | length limits; `null` means unchanged for required fields; offerings typed |

## Behaviour and status codes

| Where | Before → after |
| --- | --- |
| Partner changes with a PENDING or SUSPENDED account | accepted → 403 |
| Any partner request after suspension or deletion | accepted until token expiry → 403 |
| `POST /public/site-visits` for an unknown or unpublished listing | stored a lead or succeeded → 404, nothing stored |
| Invalid ID in a route or filter | 500 → 422 (404 where the route looks one up) |
| Missing record on admin review routes | 500 → 404 |
| `GET /analytics/funnel` as a partner | site-wide figures → 403 |
| Removing a photo that is not on the listing | 200 (and deleted the image) → 404 |
| Related listings | 404 (route shadowed) → 200; unpublished base listing → 404 |
| `GET /public/search/suggestions` | always 500 → 200 |
| Custom validation failures | 500 → 422 |
| 500 responses | exception text → generic sentence |

## Added fields and headers

- Admin blog responses: both `blogId` and `_id`.
- Admin premium listings (list and detail): `budgetDisplayText`.
- Admin leads and visits: `X-Total-Count`, `X-Page`, `X-Page-Size`, `X-Total-Pages`, exposed through CORS. Body is still an array.
- Validation errors: `loc` and `msg` beside `field` and `message`. Passwords are never echoed; other input is cut to 200 characters.

## Kept on purpose despite the framework upgrade

A missing or non-bearer `Authorization` header is still 403, and a JSON body sent without `Content-Type` is still read. Newer FastAPI would have changed both.
