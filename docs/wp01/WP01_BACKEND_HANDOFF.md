# WP01 backend handoff

## Verdict: CONDITIONAL PASS

The backend work is complete and tested locally. Nothing was deployed, so **production is not yet protected by any of it**. Before release:

1. Confirm production runs MongoDB 4.4 or newer.
2. Confirm operating partners are `ACTIVE`.
3. Rehearse on a staging copy, including one real photo upload and deletion.
4. Fix the visit-request fields in the frontend (visit requests cannot succeed from the starting code).

## Where it is

| | |
| --- | --- |
| Branch | `kosmix-spaces-wp01-backend` (local only) |
| Worktree | `kosmix-spaces-worktree-wp01-backend` |
| Starting commit | `a215fc7f0e804e3a5d7804dc957f6875c4f69238` |
| Last code commit | `b6dfab38c66abc10f1ff03038ecd0b5d43c35903`; a following commit adds these documents |

`a215fc7` was checked byte for byte against the owner's working tree and the supplied archive (the archive omits two videos and `frontend/.vite`). It therefore holds the previously uncommitted owner changes on top of `main` (`9a4f759`).

## Owner work preserved

Everything in `a215fc7` is the base of the branch. The original checkout was not modified: its HEAD, status, changed-file hashes and index hash match the record taken before work began. `spaces-features` (frontend only) was not merged.

## The five approved fixes, integrated

| Fix | Commit |
| --- | --- |
| Related-listings route order | `9f2b56a` |
| Keep parking and power backup from partners | `1692592` |
| Published blog in the sitemap | `62737e1` |
| No hyphen-damaged blog slugs | `0ad8737` |
| Canonical URL defaults to the site's domain | `c10a35c` |

Backend parts only, taken from `spaces-bug-fixes`. No stored record is rewritten; existing URLs are unchanged.

## New fixes, most severe first

1. **Images could be deleted across accounts.** A partner could remove another partner's photo from storage.
2. **Unapproved and suspended partners could change data**, and suspension did not take effect until the token expired.
3. **Design-system configuration** could be changed, imported, reset and exported by anyone.
4. **Public blog and locality routes exposed internal data**: editor notes, author IDs, analytics, image IDs, reviewer IDs, rejection reasons, unapproved localities, scheduled posts. (Listing routes already excluded `adminNotes` at the start; tests now hold that.)
5. **Vulnerable request parsing**: multipart and framework advisories reachable without signing in.
6. **A rejected listing stayed public**, and photo changes went live without approval.
7. **Visit requests** stored leads for bad or unpublished listings.
8. **Partner edits lost data** (offering changes, new photos, the URL), and a failed submission left a half-made listing.
9. **Server errors showed exception text.**
10. **Admin**: blog list failed after creating a post; blog ID differed between responses; no budget text; review buttons failed; no lead totals.
11. **Analytics** events were never attributed to a partner; CSV export could carry formulas; partners could read site-wide figures.
12. Sign-in failed for `+` addresses and matched email as a pattern; bad IDs and page numbers caused server errors; search suggestions always failed; new submissions were not counted as pending.

## Evidence

91 tests passed at the start; 284 pass now. Run against the starting code, the final tests give 139 failures. See `WP01_TEST_RESULTS.md`.

## Review

The diff was reviewed by the same agent that wrote it, including a second pass over the rewritten partner routes that added tests. **No independent review was done.** The security-sensitive files to read first: `app/core/security.py`, `app/services/photo_ownership.py`, `app/routers/premium_listings.py`, `app/schemas/public_blog.py`, `app/schemas/public_location.py`.

## Deferred and unchecked

- Frontend work and owner decisions: `WP01_OPEN_ISSUES.md`.
- Integration guide: `WP01_FRONTEND_INTEGRATION_CONTRACT.md`. API changes: `WP01_API_CONTRACT_DIFF.md`.
- Not checked: production database and data, Cloudinary, deployment settings, Docker build, CORS origins, load, browsers.

## To undo

Each group of fixes is its own commit and can be reverted alone. Reverting the dependency commit (`8c8c35e`) also restores the known vulnerabilities.
