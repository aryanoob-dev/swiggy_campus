# Campus Connect: 5-minute demo

Setup once: `psql -d swiggy_campus -f server/sponsorship.sql && cd server && npm run seed && npm run dev`, then `cd client && npm run dev`.
Every login uses password `password123`; the login page has one-click demo buttons.
All analytics numbers are seeded sample data and the app says so on screen.

| Min | Who | What to show | Say |
|-----|-----|--------------|-----|
| 0:00 | Student `student@campus.com` | Dashboard: journey tracker, "Next step" card, sponsorship totals | "A club organiser always sees the one next thing to do." |
| 0:30 | Student | **Create event**: fill basics, add an evidence link, submit | "Sponsors only see events a Swiggy reviewer has checked." |
| 1:00 | Verifier `verifier@campus.com` | Queue → approve evidence, enter verified registrations, **Verify event** | "Estimated footfall and verified registrations are always shown separately." |
| 1:45 | Restaurant `owner5@campus.com` (₹1k–5k) | Event marketplace: match scores with reasons, budget filter, open an event | "A small cafe sees events it can afford, and why they match." |
| 2:30 | Restaurant | Proposal from Mind Spark → ROI snapshot, **Counteroffer** (change amount, remove an item) | "ROI is a labelled estimate with adjustable assumptions, never a promise." |
| 3:15 | Student | Open the proposal: version history shows exactly what changed → **Accept** | "Nothing is lost: every offer is kept." |
| 3:45 | Both | Agreement: both confirm → deliverables board → evidence link → other side approves | "Both sides sign off on what was promised, and prove it." |
| 4:15 | Restaurant `owner2@campus.com` | Robotics Expo campaign results: KPI cards, charts, "Not available yet" for repeat purchases, measurement table | "Verified, estimated and unavailable are never mixed up." |
| 4:50 | Restaurant `owner5@campus.com` | Winter Quiz Night: completed, 5-star review → shows on the organiser's event pages | "Reviews build the credibility the next sponsor sees." |

Backup if something breaks: `cd server && npm run seed` resets all demo data.

## What the demo does not claim
- Analytics are sample data (`DEMO_SAMPLE`). Nothing here is a real Swiggy figure.
- The live campaign shows a negative ROI six days in. That is what the sample numbers give.
