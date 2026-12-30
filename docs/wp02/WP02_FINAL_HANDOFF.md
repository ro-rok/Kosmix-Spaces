# Kosmix Spaces WP02: final frontend integration

## Verdict

**CONDITIONAL PASS** as a local release candidate.

Conditions before it can be called ready:

1. Make a production build of the final code (`npm run build` in `frontend/`) and run the browser tests
   against it (`E2E_SERVER=preview`). Neither was done on the final code.
2. Complete the staging checklist in `WP02_DEPLOYMENT_AND_ROLLBACK.md`, including real image storage,
   production settings and the items in `WP02_OPEN_ISSUES.md` marked "Before production".

This is a statement about a release candidate built and tested on one machine with synthetic data.
It does not authorise production: see the deployment checklist. Nothing was pushed, deployed or opened
as a pull request.

## What was delivered

- **Public site**: the approved Immersive design, inside the existing React application, on the real API.
- **Partner portal** (`/partner/*`): real registration, sign-in, listings, photographs and analytics, in
  the same design. Accounts waiting for approval are read-only; suspended or deleted accounts lose access.
- **Admin portal**: the approved restyling on the existing pages, permissions and workflows, with the
  listed faults fixed (posts open in the editor and save, edit links, budget column, pagination of leads
  and visits, review actions, error messages).
- **Seven features** consolidated, each with a switch.
- **Backend follow-ups**: preference routes require the owner; production is the default when the
  environment is unset; new passwords bcrypt would cut short are refused; tested versions pinned in
  `backend/constraints.txt`; an integration run fails, rather than skips, when the database is missing.
- **Dependencies**: React 19, one copy, installed without `--force` or `--legacy-peer-deps`.

## Identities

| What | Commit |
|---|---|
| Original owner snapshot | `a215fc7f0e804e3a5d7804dc957f6875c4f69238` |
| Starting point (end of WP01) | `2e557b0ae49aa1dd1dee57df8830a24eb0366092`, tree `b20485885467d41021af93ff5e55750a18f50eb7` |
| Bug fixes carried over | `1915de4` |
| Design, partner and admin integration | `bd01b8e` |
| Backend follow-ups | `b57533a` |
| Browser tests and the faults they found | `ff0bd00` |
| Final application code | `feb3d94c630abc75230b751fbd55101b058e7504` |

Branch `kosmix-spaces-wp02-final-integration`, local only. The last commit adds these documents;
`IDENTITIES.txt` in the archive names it.

## Run it locally

```bash
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt -c constraints.txt
```

Start the backend with `APP_ENV=dev`, your own local MongoDB and synthetic admin settings (see
`backend/README.md`). Then:

```bash
cd frontend && npm ci && npm run dev
```

## Run the checks

```bash
cd backend && REQUIRE_MONGOD=1 .venv/bin/python -m pytest tests
```

```bash
cd frontend && npm run type-check && npm run test:unit
```

```bash
cd frontend && E2E_PYTHON=../backend/.venv/bin/python npx playwright test
```

The browser tests start their own temporary database, backend and frontend, use a stand-in for image
storage, block every request that leaves the machine, and remove everything afterwards.

## Read next

| File | Contents |
|---|---|
| `WP02_BEFORE_AFTER.md` | Measurements |
| `WP02_TEST_RESULTS.md` | What was run, what passed, what was not checked |
| `WP02_FIX_RECONCILIATION_LEDGER.md` | Every earlier fix and where it is now |
| `WP02_FEATURE_INTEGRATION_MATRIX.md` | The seven features |
| `WP02_ROUTE_AND_API_CONTRACT.md` | Routes, calls and contract changes |
| `WP02_DEPLOYMENT_AND_ROLLBACK.md` | Staging checklist and rollback |
| `WP02_OPEN_ISSUES.md` | What remains |
