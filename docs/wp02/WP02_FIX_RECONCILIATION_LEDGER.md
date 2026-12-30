# WP02 fix reconciliation ledger

Every item of the earlier bug-fix report, classified against the delivered application.

- **Retained**: the earlier fix is in the delivered code unchanged (backend, or a kept frontend file).
- **Integrated**: the behaviour was carried into the new pages.
- **Superseded**: the code that had the fault was replaced; the new design cannot show it the same way.
- **N/A**: no longer applicable. **Deferred**: not done, with the reason.

"Evidence" names a test (`unit`, `e2e`, `pytest`) or says `code` when only read.

| # | Earlier fix | Result | Where it lives now / evidence |
|---|---|---|---|
| 1 | Successful enquiry blanked the site | Superseded | Old component deleted. e2e gate sends an enquiry and sees the confirmation |
| 2 | Visit request field names | Integrated | `data/submit.ts` `visitBody`; unit, e2e gate |
| 3 | Visit date sent as the UTC day | Integrated | Date sent as typed; unit, e2e gate |
| 4 | GST and meeting-room field names | Integrated | `enquiryBody`; code |
| 5 | Listing locality on enquiries from listing pages | Superseded | A listing page now sends a visit request carrying the listing ID |
| 6 | Two stacked dialogs | Superseded | Forms are pages, not dialogs |
| 7 | Analytics counted on form open | Integrated | Tracked after the server accepts; code |
| 8 | Related listings posted instead of fetched | Superseded | Nearby offices come from the public list already loaded |
| 9 | Related route order | Retained | backend; pytest `test_route_order` |
| 10 | "Parking Available" without parking | Integrated | `data/adapt.ts`; a disagreement is shown as a question |
| 11 | Parking and power lost on submit | Retained | backend; partner form sends both from the amenity ticks |
| 12 | Broken photos | Integrated | `markBroken` in `data/photos.ts`, `Img` fallback text; code |
| 13 | Same photo twice | Integrated | `distinctPhotos`; unit |
| 14 | Back did not leave Explore | Integrated | e2e visitor (Back and Forward) |
| 15 | Page number lost on reload | Integrated | `?page=` read on load; code |
| 16 | Filters from links ignored | Integrated | Filters read from the address; e2e visitor |
| 17 | Footer "Private Cabins" link | N/A | The new footer has no such link |
| 18 | Blog category/tag from the address | Integrated | `immersive/journal.jsx`; code |
| 19 | Featured article lost in search | Integrated | `journal.jsx`; code |
| 20 | Featured workspaces linked to a 404 | Integrated | `journal.jsx`; code |
| 21 | `/api-test` in production | Superseded | Page deleted |
| 22 | Duplicate description tags | Integrated | React 19 had brought the duplicates back; `components/SEO.tsx` now removes the `index.html` defaults. e2e visitor expects one of each |
| 23 | Not-found not marked | Integrated | e2e visitor |
| 24 | Sitemap lacked blog | Retained | backend; pytest `test_sitemap` |
| 25 | Slugs full of hyphens | Retained | backend; pytest `test_blog_urls` |
| 26 | Canonicals on the wrong domain | Retained | backend; pytest |
| 27–30 | Phone layout: wide cards, hidden button, header overlap, blank logo | Superseded | New layouts; e2e pages checks 320–1920 px |
| 31 | "Hotel Features" | Superseded | Wording gone |
| 32 | "City centre" claimed without data | Integrated | Locality shown, or nothing; unit |
| 33 | +91 and 0-prefixed numbers | Integrated | `phoneError`; unit |
| 34 | Locality IDs in headings | Integrated | Names used throughout; code |
| 35 | (reverted earlier) | N/A | |
| 36–38, 40 | Unlabelled controls, low contrast | Superseded | New components; e2e pages runs axe |
| 39 | Focus not returned after the gallery | Integrated | e2e visitor |
| 41 | Sitemap listing URLs redirected to Explore | Integrated | `/spaces/listing/…` opens the listing and is the canonical; e2e |
| 42 | Blank gallery arrows | Superseded | Labelled arrow buttons |
| 43 | Rejected form looked dead | Integrated | Focus moves to the first invalid field; code |
| 44 | Developer text on load error | Integrated | e2e visitor (failed load, retry) |
| 45 | Temporary error bounced to Explore | Integrated | Error stays on the page with retry; code |
| 46 | Blog failures shown as empty or 404 | Integrated | `journal.jsx`; code |
| 47 | Suggestion also searched its name | Integrated | `more/find.jsx` clears the search box; code |
| 48 | "Starting from" not the lowest | Integrated | `headline()` in `shared/logic.js`; unit. The design had taken the first offering; corrected in WP02 |
| 49 | Menu unreachable on landscape phones | Integrated | e2e visitor |
| 50 | Menu stayed open over the next page | Integrated | e2e visitor |
| 51 | No arrow keys in the gallery | Integrated | `Lightbox`; e2e opens it, arrows by code |
| 52 | Gallery advanced despite reduced motion | Superseded | The gallery never advances by itself |
| 53 | Visit slot not removable by keyboard | Superseded | New slot control; axe |
| 54 | Locality IDs shown | Integrated | as 34 |
| 55 | No way to schedule on phones | Integrated | `/request?space=…` at every width |
| 56 | Structured data claimed availability and capacity | Integrated | `ListingMeta` states neither; code |

## Items the earlier report left open

| Item | Now |
|---|---|
| Two forms of listing address | Both open; canonical and sitemap use `/spaces/listing/…` |
| Contact form sent a locality ID | Fixed: names are sent |
| Visit created a lead before checking IDs | Retained from WP01 (checked first) |
| Listing page sent errors to Explore | Fixed, see 45 |
| Gallery arrow keys | Fixed, see 51 |
| 6.4 MB home video | Removed with the old home page |
| Type-check errors | 89 at the start, 0 now |
| Response-time promises disagree | Not shown by the new pages; the API still returns "within 3 hours" (open issue) |
| No privacy policy or terms | Pages exist and say the text is not yet published (open issue) |
| Exact-address reveal never matches | Unchanged, owner decision (open issue) |
