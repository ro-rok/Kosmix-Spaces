# WP02 before and after

"Before" is the WP01 tree (`2e557b0`) on the same machine. "After" is the delivered branch.

| Measure | Before | After |
|---|---|---|
| React | 18.3 | 19.3.1, one copy |
| Production build | passes | not run on the final code |
| TypeScript errors | 89 | 0 (`.jsx` page files are not type-checked) |
| ESLint errors / warnings | 312 / 50 | 132 / 31 (none in the new site or its tests) |
| Frontend unit tests | no runner | 17 pass |
| Browser tests (headless Chromium and WebKit) | none | 140 pass (70 in each) |
| Automated accessibility checks | none | axe (WCAG 2.0/2.1 A and AA) on 44 screens, in both themes |
| Layout widths checked for sideways scroll | none | 320, 390, 768, 1024, 1440, 1920 on the same screens |
| Backend tests | 284 pass | 300 pass, none skipped |
| Production dependency advisories | 10 (7 high, 3 moderate) | 2 (1 high, 1 moderate), React Router 6 |
| All dependency advisories | 23 (2 critical, 13 high, 8 moderate) | 11 (1 high, 10 moderate) |
| Earlier fixes reconciled | | 56 items in the ledger |
| Earlier features integrated | on a separate branch, all off | 7 of 7, on, each with a switch |

## Bundle

Not measured on the final code: no production build of it was made. Run `npm run build` in
`frontend/`. Before: main script 451.8 kB (133.6 kB gzip) plus animation, React and UI vendor chunks
of 206.3, 162.6 and 105.0 kB; CSS 106.2 kB.

## First useful view

Not measured: it needs the production build.

## Lint

The remaining errors are almost all explicit `any` in the existing admin screens and API library.
They predate this work and were left rather than rewritten.
