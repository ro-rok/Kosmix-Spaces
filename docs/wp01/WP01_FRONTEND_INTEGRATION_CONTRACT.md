# WP01 frontend integration contract

What the backend on branch `kosmix-spaces-wp01-backend` really does, for the pass that connects the Immersive frontend, partner portal and admin redesign. All paths start with `/api`. Where this file and the running code differ, the code is right: `/openapi.json` lists every route.

## 1. Sign-in, headers and errors

- Partner and admin routes take `Authorization: Bearer <token>`. Tokens last `JWT_ACCESS_TTL_MIN` minutes (60 by default). There is no refresh token and no password reset.
- Partner accounts are `PENDING` (after registration), `ACTIVE` (approved by admin) or `SUSPENDED`.

| Partner state | Can sign in | Can read own data | Can change anything |
| --- | --- | --- | --- |
| PENDING | yes | yes | no, 403 |
| ACTIVE | yes | yes | yes |
| SUSPENDED or deleted | no | no, 403 | no, 403. Applies at once, even to a token already issued |

| Status | Meaning | Body |
| --- | --- | --- |
| 401 | Bad or expired token; wrong sign-in details | `{"error":{code,message,details}}` or `{"detail":…}` |
| 403 | No token, wrong role, account not allowed | same two forms |
| 404 | Not found, or not yours, or not published | `{"error":{…}}` or `{"detail":…}` |
| 409 | Already exists (registration) | `{"error":{"code":"CONFLICT",…}}` |
| 422 | Invalid input | `{"error":{"code":"VALIDATION_ERROR","message":…,"details":{"errors":[…]}}}` |
| 500 | Server fault. The text is always generic | `{"detail":"An internal error occurred. Please try again later."}` |

Each validation error from request parsing has `loc`, `msg`, `field`, `message`, `type`. Errors raised by listing submission have `field`, `loc`, `msg`, `message`. A few older rules (admin partner status, `/submit` of a saved listing) put plain strings in `errors`.

**Current `frontend/src/lib/api.ts` hides useful messages** (not changed in this pass):
- every 401 becomes "Authentication required or session expired", including a wrong password at sign-in;
- every 403 becomes "Access denied", including the suspended-account message;
- every 404 becomes "Resource not found".

Show `error.message` for these.

## 2. Partner accounts

| Call | Route | Notes |
| --- | --- | --- |
| Register | `POST /partner/auth/register` | `{workspaceBrandName, contactName, phone, email, password}`. Names 1–120, phone 1–30, password 6–128. Returns `{partnerId, …, status:"PENDING"}`. A used email is 409 |
| Sign in | `POST /partner/auth/login` | `{email, password}` → `{accessToken, tokenType}`. Email is matched ignoring capitals |
| Me | `GET /partner/auth/me` | `{partnerId, workspaceBrandName, contactName, phone, email, status}` |
| Sign out | `POST /partner/auth/logout` | Only answers `{ok:true}`. The client must discard the token |

## 3. Partner listings

### Read

- `GET /partner/listings?page&pageSize` → `{items, total, page, pageSize}`. `pageSize` is capped at 100. Newest update first.
- `GET /partner/listings/{id or slug}` → one listing.
- `GET /partner/listings/stats` → `{totalListings, pendingReview, approved, rejected, totalViews, totalEnquiries}`. `pendingReview` counts `PENDING`, `PENDING_REVIEW` and `NEEDS_INFO`. There is no separate needs-info or draft count: derive them from the list.

A listing carries `listingId, slug, displayName, overview, locality, city`, the location fields, `amenities, highlights, offerings, heroPhotos, verificationStatus, status` (the same value in lower case), `isPublished, viewCount, adminNotes, createdAt, updatedAt` and `availabilityStatus` where set.

### Statuses

| `verificationStatus` | Set when | On the public site |
| --- | --- | --- |
| `PENDING` | created but not submitted, or an approved listing was edited | no |
| `PENDING_REVIEW` | submitted | no |
| `NEEDS_INFO` | admin asks for more; `adminNotes` holds the question | no |
| `REJECTED` | admin rejects; `adminNotes` holds the reason | no |
| `APPROVED_VERIFIED` | admin approves | yes |

### Create and submit

`POST /partner/listings/submit` creates and submits in one step. It is checked first and saved completely or not at all.

- `displayName` 1–150, `overview` 10–5000, `locality` and `city` 1–100 (`city` defaults to "Delhi")
- `amenities` (up to 100), `heroPhotos` (up to 30; if empty the first offering photo is used)
- `offerings`: keys `private-offices`, `dedicated-desks`, `hot-desks`, `meeting-rooms`, `event-spaces`. At least one `enabled`, and every enabled one needs at least one photo
- offering fields: `title, description, startingPrice` (integer), `unit` (`month`, `hr`, `day`, `NA`), `budgetBand` (`₹`, `₹₹`, `₹₹₹`), `capacity`, `features, availability, enabled, photos`
- photo: `{url, publicId, width, height, bytes, format}` as returned by upload
- also `accessHours, weekendAccess, nearMetro, metroNote, parking, powerBackup`

Returns `{ok, listingId, message, listing}`.

**There is no route that saves a new draft.** The frontend's `createListing` posts to `POST /partner/listings`, which does not exist.

### Edit

- `PUT /partner/listings/{id}`: send what changes. `null` or an omitted field leaves it as it is. Offerings are merged by key; a `photos` array replaces that offering's photos. The URL changes only when the name or locality changes.
- Step-by-step forms: `PUT …/basic-info`, `…/location`, `…/offerings/{type}`.
- `POST …/validate` → `{isValid, errors, warnings}`. `POST …/submit` sends a saved listing for review. `POST …/save` marks an approved listing for re-approval.
- **Any edit or photo change to an approved listing takes it off the site until admin approves it again.** Warn before saving.
- `PUT …/availability` `{availability_status: "available"|"unavailable"}` needs no re-approval. Unavailable listings **stay public**, flagged with `availabilityStatus`.
- Partners have **no route to delete a listing**.

### Photos

| Call | Route | Notes |
| --- | --- | --- |
| Upload before saving | `POST /partner/upload-photo` (multipart `file`, `offering_type` = `hero` or an offering key) | `{ok, photo}` |
| Remove an unsaved upload | `DELETE /partner/delete-photo/{publicId}` | own uploads only. Do not use for a photo already on a listing |
| Remove from a listing | `DELETE /partner/listings/{id}/offerings/{type}/photos/{publicId}` | 404 if it is not there. The stored image survives if the listing still shows it elsewhere |
| Reorder | `PUT …/offerings/{type}/photos/reorder` | array of publicIds; unlisted photos stay, after the listed ones |

`publicId` contains slashes; encoded (`%2F`) and plain forms both work. Accepted: JPEG, PNG, WebP, HEIC up to 15 MB. A refused file is 400 with the reason in `detail`; an unknown offering type is 422; attaching another partner's photo is 422.

Do not use `POST …/offerings/{type}/photos` or `POST …/hero-photos`: both fail with a server error (see open issues).

### Partner analytics

`GET /partner/analytics/{overview|timeseries|top-localities|funnel|insights}?start&end`, scoped to the signed-in partner.

- overview: `views, clicks, enquiries, whatsappClicks, callClicks, emailClicks`, each `{current, previous, change, trend}`; `viewToEnquiryRate, clickToEnquiryRate, whatsappShareRate`; current and previous period dates
- timeseries: `{dataPoints:[{date, views, clicks, enquiries, searches, whatsapp, calls, emails}], startDate, endDate}`
- top-localities: `[{locality, city, views, enquiries, conversionRate}]`, `limit` 1–50
- funnel: `{stages:[{stage, count, conversionRate, dropOff}], totalViews, totalClicks, totalEnquiries, totalWhatsAppCalls}`
- insights: `{insights:[{type, message, value}]}`

**Events recorded before this change carry no partner**, so partner figures start from deployment. Nothing was backfilled. Show an honest empty state.

`GET /analytics/funnel` (site-wide) is now admin only.

## 4. Public listings, enquiries and visits

- `GET /public/listings` → `{items, total, page, pageSize, sort}` (`page` up to 10000). `GET /public/listings/{brand/locality/space}`, `…/{slug}/related` → `{items, total}`, `GET /public/featured` → `{items}`. Only published, `APPROVED_VERIFIED` listings. `adminNotes` is never included.
- `exactAddress` is returned on a listing detail only after that session has enquired about it (`X-Session-ID` header or `session_id` cookie).

### Enquiry: `POST /public/leads`

`name` (1–120) and `phone` (1–30) required. Optional: `email` (empty string means none), `company, teamSizeBand, budgetBandId, spaceType, moveInTimeframe, source` (≤200), `preferredLocalities` (≤50), the boolean needs, `notes` (≤5000), `listingSlug` (≤400). Returns `{leadId, message, whatsappDeepLink}`. No phone format is enforced: validate in the form. No duplicate protection: disable the button while sending.

### Visit: `POST /public/site-visits`

```json
{"name":"…","phone":"…","email":"…","visitorCount":2,
 "listingIds":["<24-character listingId>"],
 "preferredSlots":[{"date":"YYYY-MM-DD","timeWindow":"11:00 AM - 12:00 PM"}]}
```

1–20 IDs, 1–10 slots, `visitorCount` 1–500, date not before yesterday (UTC). Returns `{visitRequestId, message}`. 422 for a bad value, 404 for an unknown or unpublished listing; nothing is stored in either case. A visit is a request: nothing confirms a slot.

**Required frontend fix:** `VisitRequestForm` in the starting code sends the slug in `listingIds` and the key `timeSlot`. The API answers 422, so visit requests from that code cannot succeed. Branch `spaces-bug-fixes` already sends `listingId` and `timeWindow`. Integrate that fix.

## 5. Public blog and localities

- `GET /public/blogs/?page&limit&category&tag&search` → `{blogs, total, page, limit, totalPages}`; `limit` ≤100. Keep the trailing slash (without it the server redirects).
- `GET /public/blogs/{slug}` → one post: `blogId, title, slug, excerpt, status, contentBlocks, categories, tags, featuredImage, associatedWorkspaces, seoMetadata, publishedAt, createdAt, updatedAt, readingTime, wordCount, isFeatured, allowComments`.
- No longer returned: author ID, editor notes, analytics, social metadata, scheduling, image `publicId`/tags/variants. Scheduled posts are hidden until their time.
- Public locality routes return approved localities only, without who added or reviewed them.
- `POST /locations/localities` (active partners) `{name, cityId, metroConnected?, metroNote?}`. A new one stays pending and will not appear in the public list.

## 6. Admin

### Blog
- Every admin blog response carries both `blogId` and `_id` (same value). Use `blogId` for edit links.
- `GET /admin/blogs/` → `{blogs, total, page, limit, totalPages}`; `GET /admin/blogs/{blogId}` for the editor.
- `authorId` is a string (for example the admin's email or "admin"). Do not treat it as a database ID.

### Listings and budget
- `GET /admin/premium-listings?status&page&pageSize` returns a plain array; detail by ID or slug. Both add `budgetDisplayText`.
- `budgetDisplayText` is built from recorded prices only, for example `₹12,000/month`. When there is no price it is exactly `Not provided`. Show it as given; never compute or guess a price.
- Review: `POST …/{id}/approve` `{notes?}`, `…/needs-info` `{notes}`, `…/reject` `{reason}`. A note or reason is required for the last two. Query parameters still work.

### Leads and visits
`GET /admin/leads?status&locality&page&pageSize` and `GET /admin/site-visits?status&leadId&page&pageSize` return arrays, newest first, `pageSize` 1–100 (default 50), with headers `X-Total-Count, X-Page, X-Page-Size, X-Total-Pages` (readable cross-origin). A page past the end is `[]`. **Pagination controls are not built**: today the portal shows the first 50 only. Lead `status` and `priority` are free strings; the portal uses `NEW, IN_PROGRESS, CONVERTED, CLOSED, VISIT_REQUESTED` and `LOW, MEDIUM, HIGH`, and new leads default to `NORMAL` priority.

### Partners
`GET /admin/partners?status&search&page&pageSize` → `{items, total, page, pageSize}`; `PATCH /admin/partners/{id}/status` `{status, notes?}`.

## 7. Immersive practice API to real API

`kosmix-spaces-design-lab/src/partner/api.js` keeps accounts in the browser. **Do not ship its sample accounts, invented figures or `practice.*` calls.**

| Practice call | Real route | Class | Difference to handle |
| --- | --- | --- | --- |
| `auth.registerPartner` | `POST /partner/auth/register` | Supported | No `field` on errors; phone is not normalised |
| `auth.loginPartner` | `POST /partner/auth/login` | Supported | Unknown email and wrong password are both 401; suspended is 401 at sign-in |
| `auth.getPartnerMe`, `logoutPartner` | section 2 | Supported | |
| `partner.getListings` | `GET /partner/listings` | Supported | `{items,…}`, not a bare array; no `enquiryCount` per listing |
| `partner.getListing` | `GET /partner/listings/{id}` | Supported | |
| `partner.getListingsStats` | `GET /partner/listings/stats` | Alternative | No `needsInfo`/`draft`; derive from the list |
| `partner.createListing` (draft) | none | **Unsupported**, needs owner approval | Keep the draft in the browser and use `submit` |
| `partner.updateListing` | `PUT /partner/listings/{id}` | Supported | Requires an ACTIVE account |
| `partner.submitExistingListing` | `POST …/{id}/submit` | Supported | Sets `PENDING_REVIEW`, not `PENDING` |
| `partner.submitListing` | `POST /partner/listings/submit` | Supported | Each enabled offering needs a photo; the practice check does not require one |
| `partner.updateAvailability` | `PUT …/{id}/availability` | Supported | Not limited to approved listings |
| `partner.deleteListing` | none for partners | **Unsupported**, needs owner approval | Hide the button |
| `partner.uploadPhoto` | `POST /partner/upload-photo` | Supported | Server limit 15 MB; active accounts only |
| `partner.deletePhoto` | `DELETE /partner/delete-photo/{publicId}` | Supported | Unsaved uploads only |
| `partner.addLocality` | `POST /locations/localities` | Supported | Returns the full locality with status `PENDING` |
| `analytics.partner.*` | section 3 | Supported | Real figures; no history before deployment |
| `practice.review`, `approveAccount` | admin routes | Alternative | The admin portal does this; remove the buttons |
| `practice.removeAccount` | none for partners | **Unsupported**, needs owner approval | Admin can delete an account |

Practice limits that differ: overview is capped at 500 characters in the prototype and 5000 by the API. Statuses differ (section 3).

## 8. Cannot be promised by this backend

No customer accounts, saved lists on the server, real-time availability, booking or calendar, payments, confirmed visit slots, password reset, partner profile editing, or notifications to partners about review decisions. The enquiry response text says "We'll get back to you within 3 hours": that wording already existed; confirm it is true before showing it.
