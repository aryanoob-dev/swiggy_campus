# Campus Connect: Assumptions and Defaults

Where the brief or the spec is silent, the default chosen is recorded here. Every tunable value lives in `server/config/sponsorship.js`.

> **Spec not available.** `campus_connect_sponsorship.md` was not provided. Its sections are referenced below as "spec §N (not seen)". Everything was derived from the build prompt instead, and the entries should be checked against the spec once it is available.

## Confirmed with the product owner ("defaults are fine")

| # | Question | Decision |
|---|---|---|
| 1 | Auth / roles | Extend the existing JWT + bcrypt auth. Add a third role, `verifier`, which cannot be self-registered (`/api/auth/register` only accepts customer or restaurant). |
| 2 | Student accounts | Student organiser = an existing `customer` user + `organiser_profiles` row, with one college and one club per account. |
| 3 | Sponsor entity | The existing `restaurants` row is the sponsor, with one owner per restaurant. Settings live in `sponsor_profiles`. |
| 4 | Money | Tracked only. The parties pay each other directly. `agreements.payment_mode = 'DIRECT'`. Payments are P1. |
| 5 | Evidence | Links only for P0. File upload (multer, local disk) is optional in Phase E. The columns already allow file URLs. |
| 6 | Demo data | Real PostgreSQL + `seed.sponsorship.js`. Analytics rows are tagged `source = 'DEMO_SAMPLE'`. |
| 7 | UI scope | New design system on the new screens. In the old app only the Header changes. |
| 8 | Notifications | In-app bell only, polled every 30 s. |

## Changes to the brief's design

| Brief said | Built instead | Why |
|---|---|---|
| `package_deliverables` table | `sponsorship_packages.deliverables JSONB` | Same shape as the `offer_versions.deliverables` snapshot, so there are fewer joins and less CRUD. |
| `rating_avg` / `rating_count` columns | `AVG()` over `reviews` on read | Stored counters go stale. |
| Event `VERIFIED` and `DISCOVERABLE` | One state, `VERIFIED` (= discoverable) | They always happen together. |
| Proposal status `AGREEMENT_CONFIRMED` | Removed. After `ACCEPTED`, the agreement row owns the lifecycle. | It duplicated `agreements.status`. |
| `UNIQUE (event_id, restaurant_id)` | Partial unique index on open statuses only | A rejected organiser can propose to the same restaurant again. |
| `analytics.mock.js` adapter + metrics table | `campaign_metrics` table only | One source of numbers. A real Swiggy feed would write `SWIGGY_TRANSACTIONS` rows into the same table. |
| Status mapping mirrored on server and client | Server: legal transitions + stage derivation (`server/sponsorship/status.js`). Client: labels, colours, icons (`client/src/lib/status.js`). | Each half has one owner, so there's nothing to keep in sync. |
| Event "VERIFIED then DISCOVERABLE" on verify | A verifier rejection returns the event to `DRAFT`, with `verifier_note`. | The organiser can fix it and resubmit. There is no separate REJECTED event state. |

## Defaults where the spec is silent

| Topic | Default | Where |
|---|---|---|
| Event categories | Cultural, Tech, Sports, Fest, Workshop, Other | config |
| Deliverable "value to restaurant" / "how it's measured" text | Written from the build prompt's analytics section. **Spec deliverable table (not seen) should replace it.** | config `DELIVERABLE_TYPES` |
| 10-step student and restaurant journeys | Inferred from the 9-stage lifecycle. **Spec journeys (not seen) should replace them.** | `client/src/lib/status.js` `JOURNEYS` |
| Proposal expiry | 14 days, checked lazily on read | config |
| Max packages per event | 3 | config |
| Budget slider range | ₹1,000 – ₹1,00,000 | config |
| Matching weights | budget 35, category 20, city 20, audience 15, credibility 10. Budget partial credit up to 20 % over max. "Large audience" means 1,000 or more. | config |
| ROI model | reach = footfall × 0.6; conversions = reach × (2 % / 5 % / 10 %); revenue = conversions × ₹180 AOV; ROI = (revenue × 35 % margin − cost) / cost. All values are editable in the UI and labelled ESTIMATED. | config `ROI_DEFAULTS` |
| Budget fit | An event's "ask" is its cheapest package's cash, or its total funding needed when it has no packages yet. It fits if the ask is within `budget_min..budget_max`. In-kind value is shown but not counted. | `server/sponsorship/matching.js` |
| Submitting an event | At least one evidence item is required before an event can be submitted for verification. | `events.js` |
| Verifying an event | The event's college must be verified first. The verifier can approve both from the same queue. | `verification.js` |
| Rejections | A reason is required to reject a college, an event or a piece of evidence. | `verification.js` |
| Evidence shown to sponsors | Restaurants see only evidence the verifier approved. Organisers and verifiers see everything, with its review status. | `events.js` |
| Marketplace scope | Only `VERIFIED` events with a date today or later. | `events.js` |
| Restaurant without a budget | The marketplace still lists events, but without match scores or the budget filter, and shows a "Set your budget" banner. | `events.js` |
| Recommended events / sponsors | Served by the list endpoints, sorted by match with a `limit` (`GET /events?sort=match&limit=3`, `GET /sponsors?eventId=…&limit=3`), not by separate `/recommended-*` endpoints. | client |
| Who sends proposals | Organisers only, by sending one of their packages. Restaurant-initiated "express interest" was marked "if time permits" in the brief and is not built. The `initiated_by` column is ready for it. | `proposals.js` |
| Who can withdraw | Only the sender of the current offer. The other party can accept, counter or reject. | `proposals.js` |
| Proposal expiry | 14 days from sending, reset by every counteroffer, applied lazily on read. Expired threads cannot be reopened; the organiser can send a new proposal. | config, `proposals.js` |
| Editing a package after sending | Allowed. Sent proposals keep their own snapshot in `offer_versions`. Deleting a package keeps the proposal history (`package_id` becomes NULL). | `events.js` |
| Accepting | Creates the agreement at once (`AWAITING_CONFIRMATION`) from the accepted offer. Both parties confirm it in Phase D. | `proposals.js` |
| ROI inputs | Audience = verified registrations when available, otherwise estimated footfall (the panel says which). Cost = cash + in-kind value. | `roi.js` |
| Notification polling | Every 30 s while logged in. | `NotificationBell.jsx` |
| Student-added colleges | Visible only to the student who added them until a verifier approves them. | `profiles.js` |
| Who reviews evidence | The counterparty of the deliverable's owner. The verifier reviews event-verification evidence only. | Phase D |
| Confirming an agreement | Each side confirms once. It is blocked while the final offer has no deliverables. When both have confirmed, the final offer's deliverables are copied into tracked deliverables. | `agreements.js` |
| Agreement status | Derived, never set by hand: evidence waiting means `DELIVERABLES_UNDER_REVIEW`; else a live campaign means `CAMPAIGN_LIVE`; else all evidence-required deliverables approved means `COMPLETED`; else `CONFIRMED`. Reviews open at `COMPLETED`; the second review makes it `REVIEWED`. | `agreements.js` |
| Evidence | Links only (http/https), a note optional. Re-upload allowed after changes were requested. Rejecting needs a note. | `agreements.js` |
| Campaigns | Created, launched and ended by the restaurant only. A COUPON campaign needs a 3-30 character alphanumeric code. | `agreements.js` |
| Analytics source | `campaign_metrics` only. A metric with no rows is "Not available yet" with a reason, never 0. Quality is VERIFIED only if every row is VERIFIED. | `analytics.js` |
| Realised ROI | Only when attributed sales and cost both exist: (sales × 35 % assumed margin − cost) / cost. Always labelled Estimated because the margin is assumed. Otherwise the estimator's expected scenario, labelled as an estimate. | `analytics.js` |
| Demo analytics | Every seeded metric has source `DEMO_SAMPLE`, ESTIMATED quality, and the UI shows "Sample data for demonstration". The live demo campaign is 6 days in and shows a negative ROI; that is what the sample numbers give. | `seed.sponsorship.js` |
| Deliverable measurement | Each deliverable type says how it is measured and whether that is transaction-backed, estimated or evidence-only (`backing` in config). Wording is my guess. | config |
| Payments | The agreement says money is settled directly between the two parties. Swiggy does not process it. | `AgreementPage.jsx` |

## Open questions (spec §17, not seen)

- The exact ROI formula and attribution window. Until then the estimator is a transparent placeholder and is never mixed into verified analytics.
- The verification policy: what proof is enough to verify a college or an event. The UI states "Review policy is configurable".
- Whether in-kind value should count toward budget fit.
- Proposal expiry length, and whether expired threads can be reopened.

## What is not built

- **Real payments.** Money is only tracked; the agreement says parties settle directly.
- **File upload for evidence.** Links only. Upload needs a storage choice (and `multer`).
- **Restaurant-initiated proposals** ("express interest"). The data model supports it (`initiated_by`).
- **Real Swiggy data.** There is no connection to Swiggy transactions. The `SWIGGY_TRANSACTIONS` source exists in the schema for it, and every seeded metric is `DEMO_SAMPLE`.
- **Email or push notifications.** In-app bell only, polled every 30 s.
- **Existing-app hardening** from the first review (API URL from env, rate limiting, `helmet`, restaurant sign-up approval). Out of scope for this feature.
- **A client test suite.** The API is tested, and the UI was checked in a real browser plus an axe-core scan with zero violations on every Campus Connect page.

## Accessibility notes (Phase E)

- axe-core (WCAG 2 A/AA + best practice) reports zero violations on all Campus Connect pages as student, restaurant and verifier, at desktop and 390 px widths.
- Swiggy orange (#fc8019) is 2.3-2.5:1 on white, so Campus Connect text and buttons use #b84a00 / #c2490a (5.2 / 4.9:1). The existing food-ordering pages keep the brand orange.
- Dialogs are native `<dialog>`: Escape closes and focus returns to the trigger. Keyboard focus is outlined everywhere. The scrollable journey tracker is keyboard focusable.
- Not done: a screen-reader listening pass.
