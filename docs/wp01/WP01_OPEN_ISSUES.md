# WP01 open issues

Nothing here is fixed. Items were found while reading or testing and left because they need a decision, a frontend change or data access.

## Check before deploying

1. **MongoDB 4.4 or newer** is required by the new driver. Confirm the production version.
2. **Operating partners must be `ACTIVE`.** A `PENDING` partner who works today will get 403 on every change.
3. **Cloudinary folder mode.** Deletion now checks that the `publicId` path names the partner or listing. In dynamic-folder mode IDs carry no folders, so images would be kept (orphaned), not deleted.
4. **`DEBUG` must be false** in production: it defaults to true and exposes `/api/debug`.
5. **Blog canonical URLs** now default to `SITE_URL`. Check that it is the Kosmix Spaces domain. Stored posts were not rewritten.
6. Build the Docker image and exercise sign-in, submission and one real upload on a staging copy: the framework jumped many versions.

## Owner decisions

| Issue | Detail |
| --- | --- |
| Address disclosure | Any enquiry with a matching slug and session reveals `exactAddress`. This is existing behaviour |
| No rate limiting | Sign-in, registration, enquiries, visits and analytics events can be flooded |
| Account discovery | Sign-in says whether an email has an account |
| Response-time promise | The enquiry reply says "within 3 hours" |
| Suspended or deleted partners | Their approved listings stay public |
| Visit leads | Saved with status `NEW`, although the route asks for `VISIT_REQUESTED` |
| Unknown listing in an enquiry | The enquiry is still saved |
| Design preferences | `/api/design-system/preferences/{user_id}` can be read and written without signing in |
| Partner drafts and deletion | No route exists (the prototype has both) |

## Known defects left in place

| Severity | Issue |
| --- | --- |
| Medium | `POST …/offerings/{type}/photos` and `…/hero-photos` call themselves instead of the upload service and always fail. The frontend does not use them |
| Medium | Locality `listingCount` is not reduced on reject or unpublish, and counts again on re-approval |
| Medium | `DELETE /partner/delete-photo/…` can remove an image that a saved listing still shows |
| Low | `ListingBuilder` posts to `POST /partner/listings`, which does not exist |
| Low | The WhatsApp message never includes the locality (reads a `locationData` field that does not exist) |
| Low | `GET /api/analytics/listing/{id}` always refuses partners; `/api/analytics/partner/{id}` compares IDs as text |
| Low | Lead status and priority accept any string |
| Low | If both writes of a visit fail in sequence (visit, then the clean-up), a lead remains. A transaction would need a replica set, which was not assumed |
| Low | Listing validation prints debug lines, including listing names |

## Frontend work for the next pass

1. Send `listingId` and `timeWindow` in visit requests (in `spaces-bug-fixes`). **Visit requests cannot succeed without it.**
2. Blank blog editor and invalid edit links: load by `blogId`.
3. Show `budgetDisplayText` in the admin budget column.
4. Add lead and visit pagination controls.
5. Show the server's message for 401, 403 and 404.
6. Explain before an edit that an approved listing leaves the site until re-approved.
7. Frontend parts of the five approved fixes, and a frontend dependency audit.
