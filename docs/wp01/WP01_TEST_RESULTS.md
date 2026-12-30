# WP01 test results

All runs were headless, on synthetic data, against a disposable MongoDB started by the tests on 127.0.0.1 and removed afterwards. Python 3.11.18.

## Before and after

| Measure | Starting code `a215fc7` | Final |
| --- | --- | --- |
| Tests collected (`pytest tests`) | 91 | 284 |
| Passed | 91 | 284 |
| Failed | 0 | 0 |
| Skipped | 0 | 0 |
| Warnings | 6 | 9 (deprecations) |
| Bare `pytest` | 91 passed, 2 failed | 284 passed, 2 failed |
| Ruff core rules (`E4,E7,E9,F`, `app` and `tests`) | 132 | 114 |
| Type check | none configured | none configured |
| Packages with advisories | 8 of 56 | 3 of 57 |

The two bare-`pytest` failures are the old scripts `test_keep_alive.py` and `test_submission.py` outside `tests/` (async functions with no async runner). They failed before and were not touched.

**The final tests run against the starting code: 145 passed, 139 failed.** That is the evidence the new tests detect the defects rather than only describe the new code. Some of those 139 fail because a field or header did not exist yet, so the number is not a defect count.

## Test files

| File | Tests | Covers |
| --- | --- | --- |
| `integration/test_partner_listings.py` | 57 | submit, edit, photos, paging, IDs |
| `integration/test_leads_and_visits.py` | 45 | enquiry and visit integrity, lead paging |
| `integration/test_admin.py` | 40 | blog identity, budget text, review routes, search, export, analytics |
| `integration/test_authorization.py` | 36 | roles, account states, ownership, sign-in, error text |
| `integration/test_public_exposure.py` | 10 | private fields on public routes |
| Existing and five-fix tests | 96 | listing filters, sorting, privacy, capacity, the five approved fixes |

Nothing was skipped, removed or weakened to make the suite pass.

## Run it

```bash
cd backend
python -m pytest tests -q
```

Integration tests need a `mongod` binary: they use `$MONGOD_BIN`, else `mongod` on the PATH, else one in `~/.cache/mongodb-binaries`, and **skip** if there is none, so check the skip count. The final code passed with MongoDB 8.0.17 and 8.3.16 (273 tests at the time of that two-version run; the 11 added later ran on 8.3.16).

## Dependency audit (OSV, package names and versions only)

| Package | Before | After |
| --- | --- | --- |
| fastapi | 0.104.1 | 0.170.7 |
| starlette | 0.27.0 (7 advisories) | 1.11.2 |
| python-multipart | 0.0.6 (9) | 0.0.37 |
| pymongo / motor | 4.6.0 (6) / 3.3.2 | 4.20.3 / 3.7.1 |
| python-jose | 3.3.0 (3) | 3.5.0 (1 still listed) |
| anyio | 3.7.1 (2) | 4.17.0 |

Still listed, none with a fixed release:

| Package | Advisory | Why it does not reach this app |
| --- | --- | --- |
| python-jose 3.5.0 | CVE-2024-33663, algorithm confusion | tokens are HMAC (`HS256`) and decoding pins the one configured algorithm |
| ecdsa 0.19.2 | CVE-2024-23342, timing attack on ECDSA | no ECDSA signing |
| pillow 13.0.0 | CVE-2026-137940, `ImageMath` crash | `ImageMath` is not used |

Frontend packages were not audited (second pass).

## Not tested

Cloudinary (replaced by stand-ins), email or WhatsApp delivery, the production database and its data, deployment, the Docker image build, load, and any browser. The frontend was read, not run.
