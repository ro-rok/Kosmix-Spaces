# WP02 open issues

None of these was introduced by WP02 unless it says so. "Owner" means a decision or access only the owner has.

## Before production

| # | Issue | Effect | Next step |
|---|---|---|---|
| 1 | The deployed backend (before these changes) returns private `adminNotes` on the public list | Private notes are readable today | Deploy the backend; treat existing notes as seen |
| 2 | No rate limiting on enquiries, visits, registration, sign-in or analytics events; `POST /api/design-system/analytics` needs no sign-in | Spam and password guessing | Add limits at the host or gateway |
| 3 | No privacy policy or terms text. `/privacy` and `/terms` say they are not published yet | Legal gap | Owner supplies the text |
| 4 | `frontend/src/admin/theme/view.webp` is a photograph of a real building with a visible sign; its source is not recorded | Possible rights problem (introduced with the admin redesign) | Confirm the right to use it or replace it |
| 5 | Production settings, Cloudinary behaviour and data were not checked | Unknown | Follow the staging checklist |

## Product decisions (nothing was invented)

- Exact addresses are never revealed after a visit request: the stored key does not match. Fixing it
  starts disclosing addresses.
- Enquiry and visit API responses still say "within 3 hours". The new pages do not show it.
- Availability defaults to "available" although nothing records it. The new pages do not claim it.
- Editing an approved listing removes it from the public site until it is approved again. The partner
  is told before saving.
- A partner cannot delete a listing or account, reset a password, or replace building photos after
  submission: the server has no supported way.

## Technical

| Issue | Detail |
|---|---|
| Other design-system endpoints | The preference and config routes returned 500 (database ID in the response) and are fixed. Other admin-only design-system routes look likely to have the same fault; not tested, no page calls them |
| Photo addresses carry the partner's database ID | The upload folder is named after it, so the public list and pages reveal it inside photo addresses. Existing behaviour; changing it affects stored photos and ownership checks |
| Vercel Analytics and Speed Insights never load | `SafeAnalytics` uses `require`, which the browser build does not have; unchanged from before. Fixing it starts sending data, so it is the owner's call |
| React Router 6 advisories | Two entries remain in the production audit (one high). The fix is React Router 7, a major upgrade not done here. The open-redirect case needs a navigation target taken from the visitor: the only one (`?next=` after partner sign-in) is matched against a fixed pattern. The other concerns server rendering, which is not used |
| Remaining development-only advisories | Lint and typography tooling; not shipped to visitors |
| Upload folder is doubled | `kosmixspaces/kosmixspaces/partners/…`; existing behaviour, changing it affects stored photos |
| Admin partner update prints the request body | To server logs; existing |
| Partner drafts are per browser | There is no server draft; the page says so |
| Unknown addresses answer HTTP 200 | Single-page rewrite; the page is `noindex` |
| Lint | ESLint still reports errors in older admin and library code (see test results); `.jsx` files are linted for unknown names and hook order, not unused variables, and are not type-checked |
| Removed tests | `components/__tests__/AccessibilitySystem.test.tsx` and `contexts/__tests__/auth-verification.ts` had no runner and had never run; deleted |
| Existing data | A broken photo, two listings without photos, parking and power-backup flags that disagree with amenities, addresses inside some slugs (from the earlier review) |
