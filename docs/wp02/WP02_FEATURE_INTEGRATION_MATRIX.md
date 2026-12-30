# WP02 feature integration matrix

Each feature has one implementation, in the approved design (`frontend/src/site`). The earlier
`features/*` versions are not carried as a second copy. A feature is on unless its variable is exactly
`false` at build time; turning one off needs a rebuild and redeploy, nothing else.

| Feature | Route or place | Switch | What a visitor gets | Stored in the browser | Differences from the earlier version |
|---|---|---|---|---|---|
| Shortlist and comparison | `/shortlist`, save buttons on cards and listings | `VITE_FEATURE_SHORTLIST` | Saved offices side by side, "show only what differs", print, one WhatsApp message about all of them | Listing IDs (`kosmix-site`) | No limit of four. Saved by ID, so an earlier `kosmix_shortlist` is not read |
| Visit preparation | Visit request (`/request?space=`) | `VITE_FEATURE_VISIT_PREP` | Questions drawn from the record, own question, copy, WhatsApp or email after sending, print | Ticked questions | Lives in the request form, not a separate sheet. The server has no field for the questions, and the page says so |
| Meeting room finder | `/meeting-rooms` | `VITE_FEATURE_MEETING_ROOMS` | Rooms filtered by city, people and equipment | Nothing | |
| Team fit | `/teams`, listing and comparison pages | `VITE_FEATURE_TEAM_FIT` (the `/teams` page) | Headcount against each recorded range, with pre-filled form values marked "confirm" | Team size | The switch removes the Teams page and its link; fit labels on listings stay |
| Photo gallery | Listing page (`?photo=n`) | `VITE_FEATURE_PHOTO_GALLERY` | Full-screen viewer, arrow keys, swipe, Back closes it | Nothing | |
| Responsive images | All listing photographs | `VITE_FEATURE_RESPONSIVE_IMAGES` | Smaller copies for smaller screens | Nothing | Applies to Cloudinary addresses; others are used as they are |
| Finder | `/find` | `VITE_FEATURE_FINDER` | A few questions, then matching offices with what each leaves unsaid | The brief | Rules only; no model or server scoring |

## Rules that hold everywhere

- **The same answers give the same order.** Ranking is by the needs met, then fit, then a stable number.
- **Unknown is not a mismatch.** A missing capacity or price is shown as "not published" and ranks
  above "too small", never as a failure.
- **No invented facts.** Prices are the recorded starting figures, without a seat basis, and say so.

## Removing a feature for good

Delete its route in `site/Site.jsx` and its flag in `site/data/flags.ts`; TypeScript and the build point
at what remains. Unlike the earlier branch, the features are not one commit each, so `git revert` does
not remove a single one.
