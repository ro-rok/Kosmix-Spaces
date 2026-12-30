# WP02 staging, deployment and rollback

Nothing here has been run against a hosted environment. Production needs the owner's authorisation.

## Before staging (owner verifies)

| # | Check | How |
|---|---|---|
| 1 | MongoDB is 4.4 or newer | database console |
| 2 | Every partner who should work is `ACTIVE` (partners without a status may be refused) | admin Partners page or a count by `status` |
| 3 | Cloudinary folder mode, and that an upload then a delete works | upload and remove a test photo as a test partner on staging |
| 4 | `APP_ENV` is unset or `prod` and `DEBUG` is false on the server. The default is now production; local machines need `APP_ENV=dev` | deployment settings |
| 5 | `SITE_URL` and the canonical host agree with the host that serves the site (`kosmixspaces.in` currently redirects to `www.`) | host settings |
| 6 | `CORS_ORIGINS` names the site's origins | deployment settings |
| 7 | The frontend build uses Node 20.19+ or 22.12+, `npm ci`, `npm run build`, with `VITE_API_BASE_URL` set to the backend origin | build settings |
| 8 | The single-page rewrite serves `index.html` for unknown paths | host settings |
| 9 | Nobody expects the exact address to be revealed after a visit request (it is not) | product decision |
| 10 | Rate limiting or abuse protection in front of enquiries, visits, registration, sign-in and analytics | the application has none |
| 11 | Listing data: photos load, prices and capacities are real, no full addresses in slugs | admin |
| 12 | The right to use `frontend/src/admin/theme/view.webp` (admin sign-in picture) | design owner |

## Staging

1. Deploy the backend from this branch with `pip install -r requirements.txt -c constraints.txt`.
2. Run `GET /health` and open `/docs` to confirm the build.
3. Build and deploy the frontend against that backend.
4. With synthetic accounts, walk: partner registers → admin approves → partner submits → admin approves →
   the listing is public → enquiry → visit request → admin sees both → partner edits → listing is hidden
   until approved again.
5. Check `/sitemap.xml`, `robots.txt`, one listing's page source title and canonical after load, and the
   admin pages.
6. Delete the synthetic records.

## Order for production

Backend first, then frontend. The new frontend relies on backend behaviour from the first pass (partner
listing detail, pagination headers). The old frontend keeps working with the new backend, except that a
new partner password over 72 bytes is refused.

## Rollback

| What | How | Data effect |
|---|---|---|
| Frontend | Redeploy the previous build (keep it; on Vercel, promote the previous deployment) | None. New browser storage keys are ignored by the old build |
| Backend | Redeploy the previous backend | None: no migration and no new collections |
| One feature | Set its `VITE_FEATURE_*` variable to `false`, rebuild | None |

The previous backend published `adminNotes` on the public listing list; rolling back the backend brings
that back. Prefer rolling back the frontend alone.
