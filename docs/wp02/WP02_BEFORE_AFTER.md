# WP02 before and after

"Before" is the WP01 tree (`2e557b0`) on the same machine. "After" is the delivered branch.

| Measure | Before | After |
|---|---|---|
| React | 18.3 | 19.3.1, one copy |
| Production build | passes, 9.63 MB | passes, 4.48 MB |
| TypeScript errors | 89 | 0 (`.jsx` page files are not type-checked) |
| ESLint errors / warnings | 312 / 50 | 132 / 31 (none in the new site or its tests) |
| Frontend unit tests | no runner | 17 pass |
| Browser tests (headless Chromium and WebKit) | none | 140 pass (70 in each), on the dev server and on the production build |
| Automated accessibility checks | none | axe (WCAG 2.0/2.1 A and AA) on 44 screens, in both themes |
| Layout widths checked for sideways scroll | none | 320, 390, 768, 1024, 1440, 1920 on the same screens |
| Backend tests | 284 pass | 300 pass, none skipped |
| Production dependency advisories | 10 (7 high, 3 moderate) | 2 (1 high, 1 moderate), React Router 6 |
| All dependency advisories | 23 (2 critical, 13 high, 8 moderate) | 11 (1 high, 10 moderate) |
| Earlier fixes reconciled | | 56 items in the ledger |
| Earlier features integrated | on a separate branch, all off | 7 of 7, on, each with a switch |

## Bundle

Both production builds, measured the same way (kB = 1000 bytes, gzip level 9).

| Loaded by every page | Before | gzip | After | gzip |
|---|---|---|---|---|
| Scripts | 967.8 | 303.1 | 490.9 | 158.2 |
| Stylesheet | 106.2 | 18.2 | 82.3 | 17.6 |

| Loaded only when needed (after) | kB | gzip |
|---|---|---|
| 3D walk on the home page, only with a capable graphics chip | 544.5 | 137.9 |
| Admin analytics | 513.9 | 142.8 |
| Admin shell | 263.3 | 78.4 |
| Partner portal script and stylesheet | 56.7 + 27.0 | 18.5 + 5.5 |

The largest lazy chunk before was the admin insights panel at 460.4 kB (126.7 gzip).

## First useful view

Production builds served locally with the connection slowed to 10 Mbit/s and 100 ms, cache off,
headless Chromium, six made-up listings, median of five loads. "Useful" means the page heading is
showing and, on Explore, the first office is listed.

| Page | Useful, ms (before / after) | Largest paint, ms | Scripts, KiB | Images, KiB |
|---|---|---|---|---|
| Home, desktop | 920 / 450 | 920 / 456 | 299 / 156 | 279 / 56 |
| Home, phone | 916 / 469 | 904 / 472 | 299 / 156 | 279 / 39 |
| Explore, desktop | 923 / 636 | 884 / 780 | 299 / 156 | 97 / 14 |
| Explore, phone | 919 / 629 | 864 / 748 | 299 / 156 | 93 / 9 |

The new pages also load 29 KiB of fonts. Headless Chromium has no graphics chip, so the home page
showed the still picture. A visitor with one also downloads the 3D walk script above, a small data
file and one panorama for the current theme (about 0.1 to 0.3 MB by screen size and theme); none of
that is in these figures. The test
photographs are flat colour, so real listing photographs will weigh more. Raw output:
`logs/first-view.json`.

## Lint

The remaining errors are almost all explicit `any` in the existing admin screens and API library.
They predate this work and were left rather than rewritten.
