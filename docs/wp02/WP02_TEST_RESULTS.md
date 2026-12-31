# WP02 test results

All runs were on one Mac, against a temporary MongoDB, synthetic records and a stand-in for image
storage. The browser tests block requests that leave the machine and record, without opening,
WhatsApp, email and telephone links. Logs are in `logs/`.

| Check | Result | Log |
|---|---|---|
| Browser tests, headless Chromium and WebKit, dev server | 140 passed (70 per engine), none failed or skipped | `logs/e2e.log` |
| Backend tests with a real database (`REQUIRE_MONGOD=1`) | 300 passed, 9 warnings, none skipped | `logs/backend-pytest.log` |
| Frontend unit tests | 17 passed | `logs/unit.log` |
| TypeScript | 0 errors | `logs/type-check.log` |
| ESLint | 132 errors, 31 warnings, all in older admin and library code | `logs/eslint.log` |
| Production build (`vite build`) | Passes | figures in `WP02_BEFORE_AFTER.md` |
| Browser tests against the production build | 140 passed (70 per engine), none failed or skipped | `logs/e2e-production-build.log` |

## What the browser tests cover

| File | Covers |
|---|---|
| `pages.spec.ts` | 26 public, 6 partner and 12 admin screens: renders, no page errors, six widths, axe in both themes |
| `gate.spec.ts` | Partner registers → admin approves → partner submits → admin approves → public → enquiry → visit → admin sees both → partner edits → hidden until approved again |
| `security.spec.ts` | Another partner's listing and photographs, unapproved, suspended and invalid tokens, role separation, private fields, production debug page, password length |
| `partner.spec.ts` | Waiting account and device-only drafts, edit and resubmit, availability, photo removal, nothing unsupported offered |
| `admin.spec.ts` | Pagination, review actions, missing record, posts, locality approval, lead, visit and partner updates, delete and archive |
| `visitor.spec.ts` | Filters with Back and Forward, shortlist, metadata, theme and motion, failed load, refused enquiry, gallery by keyboard, phone menu, 3D hall fallback and loss |

## Faults these tests found, now fixed

| Fault | Where it came from |
|---|---|
| Cancelling "Delete listing" left the admin page unclickable until reload | Introduced by the WP02 dependency update |
| Admin dashboard crashed on newer browsers | Existing code, surfaced by newer browser behaviour |
| Archiving a post reported "Failed" although it succeeded | Existing |
| Admin buttons and lists without accessible names; several screens scrolled sideways on phones | Existing |
| "Add Note" in the leads menu did nothing | Existing (removed) |
| Listing price showed the first offering, not the cheapest | The approved design; undid an earlier fix |
| Every public page carried two descriptions and two sets of social tags, the defaults first | Introduced by the React 19 update |
| Each return to the home page left another 3D context alive | The approved design |
| A long email address widened the partner overview on a small phone | The new partner design |

## A correction to the tests

The first run against the production build had one failure, in the test that the partner portal offers
nothing the server cannot do. The application was right: the test had matched the "Approved 1" filter
button. It had passed on the dev server only because it looked before the listing had loaded. It now
waits for the listing and matches "approve" as a whole word. Three other checks that something is
absent could pass the same empty way and now wait for their page too. Both full runs above are with
these corrections.

## Not checked

- Real image storage (Cloudinary), hosting, production settings or production data.
- Physical phones, iOS Safari, Android browsers, Firefox. WebKit and Chromium ran headless on a Mac.
- A screen reader, or keyboard-only use of every admin screen. axe finds only some faults.
- The 3D hall on a real graphics chip: the test browsers draw it in software and are told otherwise.
- Printed pages on paper or as PDF.
- Delivery of WhatsApp or email messages. Nothing was sent.
- Behaviour under load, and rate limiting (there is none).

## Tests removed

`components/__tests__/AccessibilitySystem.test.tsx` and `contexts/__tests__/auth-verification.ts` had
no test runner and had never run. No test that ran before was removed or weakened.
