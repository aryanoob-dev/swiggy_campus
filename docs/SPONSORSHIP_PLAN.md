# Campus Connect Sponsorship Marketplace: Implementation Plan

Status: **draft for review**. No code has been written yet.

## 1. What already exists and can be reused

| Need | Already in repo | Reuse plan |
|---|---|---|
| Auth, JWT, bcrypt | `server/auth.js` (`requireAuth`, `requireRole(...roles)`, role inside the JWT) | `requireRole('verifier')` works once the DB CHECK allows the role. `/register` already rejects any role other than customer or restaurant, so nobody can sign up as a verifier. |
| Sponsor entity | `restaurants` table, `owner_id` → users, 5 seeded owners (`owner1..5@campus.com`) | Restaurant owners act as sponsors. Look up `restaurantId` the same way login does. |
| Transactions | `db.pool.connect()` + BEGIN/COMMIT pattern in `server/orders.js` | Copy this pattern for accept, confirm and seed. |
| API client | `client/src/api.js` `request()` | Use it unchanged. |
| Polling | `Dashboard.jsx` / `OrderStatus.jsx` (5 s intervals) | Use the same pattern for the notification bell, at 30 s. |
| Design tokens | `index.css` `:root` already has orange, text, green, red, border, shadows and radius | Extend this `:root` instead of creating a second token set. Don't rename existing variables, so the old pages keep working. |
| Tests / CI | `server/smoke-test.js` (zero-dependency, boots the app) + CI (schema, double seed, test, build) | Add `sponsorship-smoke-test.js` and add the migration and new seed to CI. |

## 2. Gaps in the brief

1. **The specification file `campus_connect_sponsorship.md` is missing.** Only the build prompt was uploaded. The prompt calls the spec the source of truth, and it refers to spec §7 (lifecycle), §15 (acceptance), §17 (open questions), the deliverable "value / measurement" table, and the 10-step journeys. Without the spec, those parts would have to be inferred from the prompt.
2. **The proposal/agreement status model is defined twice.** `proposals.status` has `AGREEMENT_CONFIRMED`, and `agreements.status` has `CONFIRMED` as well.
3. **Analytics are defined twice.** There is a `campaign_metrics` table and also an `analytics.mock.js` adapter that "returns seeded sample numbers". Two sources of the same numbers will drift apart.

## 3. Suggested changes to the brief (smaller, same demo)

Each change below keeps the properties the brief marks as required: append-only offers, estimated vs verified kept apart, metrics tagged with source and quality, and evidence tied to deliverables.

### Schema (17 tables → 14)
- **Drop `package_deliverables`.** Store a package's deliverables as `deliverables JSONB` on `sponsorship_packages`. `offer_versions.deliverables` already copies them as JSONB, so a template table adds joins and CRUD for nothing.
- **Drop the `rating_avg` / `rating_count` columns** on organiser and sponsor profiles. Compute them with `AVG()` from `reviews` when read. Denormalised counters go stale and need triggers.
- **Merge event `VERIFIED` and `DISCOVERABLE`.** The verifier's approval makes the event discoverable directly. Two states that always occur together just add a transition that can be forgotten. Keep `VERIFIED` as the display label.
- **Remove `AGREEMENT_CONFIRMED` from `proposals.status`.** Once a proposal is `ACCEPTED`, the agreement row owns the lifecycle. The display-status helper reads both.
- **Replace `UNIQUE(event_id, restaurant_id)`** with a partial unique index on active statuses (`PROPOSAL_SENT`, `NEGOTIATION`). The plain constraint means a rejected organiser can never re-propose to the same restaurant.
- **Add `updated_at` only where something reads it** (events, proposals, agreements).

### Server structure
- **One analytics source.** `campaign_metrics` is the single store. The seed writes `DEMO_SAMPLE` rows, and a future Swiggy integration would write `SWIGGY_TRANSACTIONS` rows into the same table. The "adapter" is just the query. This drops `analytics.mock.js`.
- **Status logic split by job, not mirrored.** `server/sponsorship/status.js` owns the allowed transitions (`transition()`), and `client/src/lib/status.js` owns labels, colours and icons. Neither needs the other's half, so nothing is duplicated to keep in sync.
- **About 7 server files instead of 12.** `profiles.js` (onboarding, colleges, sponsors), `events.js` (events, evidence, packages), `proposals.js`, `agreements.js` (agreements, deliverables, evidence review, campaigns, reviews), `verification.js`, `notifications.js`, `insights.js` (matching, ROI, analytics). Config lives in `server/config/sponsorship.js`.

### Uploads
- **Links-only evidence for P0, upload in Phase E if time allows.** Uploads need multer, a new dependency, plus static serving, type and size checks, and an `uploads/` folder that is lost on most free hosts. The `file_url` / `link_url` columns stay, so adding upload later only touches one route.

### Frontend
- **Smaller design system.** Build only the components the screens actually use. In the order needed: `Button`, `Card`, `StatusChip`, `VerifiedBadge`, `EstimatedBadge`, `Field` (input/select/textarea with label, hint and error), `Modal`, `EmptyState`, `Skeleton`, `Toast`, `Stepper`, `KpiCard`, `Timeline`. Skip `Tabs`, `Table` (cards work on mobile anyway), `Avatar`, `ProgressBar` and `Drawer` (the modal is enough) unless a screen needs them.
- **Don't restyle the old flow.** Change only the Header, adding the Campus Connect link and the bell. The prompt says the old pages must stay functionally untouched, and restyling is where regressions come from.
- **Charts in plain SVG, no recharts.** There are 3 simple charts (line, bar, spend vs revenue), and inline SVG keeps the bundle and dependency count unchanged. Recharts is the fallback if the charts end up needing tooltips or axes polish.
- **Fewer pages.** Merge the student "Agreement + Deliverables" and "Campaign results + Review" pages into one Agreement page with sections. Merge the restaurant "Campaign management" page into the same shared Agreement page. That gives one screen per lifecycle object: Event, Proposal, Agreement.

### Quality
- **Add an API test script, which the brief left out.** `sponsorship-smoke-test.js` covers the full lifecycle plus the acceptance access checks: a restaurant can't read another restaurant's proposal, an organiser can't edit someone else's event, the offer sender can't accept their own offer, and an empty deliverables list blocks confirmation. It runs in CI.
- **Notifications use 30 s polling, not 5 s.** The bell is on every page, so 5 s polling would multiply DB load by the number of open tabs.

## 4. Phases (wait for "go" after each)

**A. Foundations**
- `docs/ASSUMPTIONS.md`, `server/sponsorship.sql` (migration), `server/config/sponsorship.js`, `server/sponsorship/status.js` + tests, and the verifier role.
- CSS tokens and the first UI components (`Button`, `Card`, `StatusChip`, the badges, `Field`, `Toast`, `EmptyState`, `Skeleton`).
- Role-aware Header link and portal shells (`/campus/student`, `/campus/restaurant`, `/campus/verify`) with route guards.
- Demo login switcher on `/login`.
- CI runs the migration.

**B. Events and discovery**
- Organiser profile and colleges.
- Event wizard (4 steps, draft autosave to the server), evidence links, submit.
- Verifier queue for colleges, events and evidence.
- Sponsor profile and budget setup.
- `scoreMatch` with reasons.
- Event marketplace ("fits my budget" on by default) and sponsor discovery.

**C. Packages, proposals, negotiation**
- Package builder (up to 3 tiers, deliverables picker with helper text).
- Send proposal.
- Shared proposal screen: accept, reject, counter and withdraw, with an append-only timeline and deliverables diff.
- Lazy expiry check.
- Notifications and the bell.
- ROI estimator (shared by the server endpoint and the client panel, editable assumptions, 3 scenarios).

**D. Agreements, deliverables, campaigns, analytics**
- Dual confirmation, which materialises deliverables.
- Evidence submission and review, auto-moving the agreement to `DELIVERABLES_UNDER_REVIEW` and then `COMPLETED`.
- Campaign create, launch and end.
- Analytics: KPI cards with verified, estimated or not-available states, a demo-data banner and SVG charts.
- Reviews, then `REVIEWED`.

**E. Polish and demo**
- `seed.sponsorship.js` (idempotent, run twice in CI).
- Mobile pass, accessibility pass, and an audit of loading, empty and error states.
- Optional file upload.
- README updates, a 5-minute demo script, and a "not built" list.

## 5. Things I will not build (P1/P2 extension points only)
AI matching (`scoreMatch` is the swap point), digital contracts, payments (`payment_mode` field only), automated verification, a real Swiggy analytics feed (it would write into `campaign_metrics`), email or SMS.
