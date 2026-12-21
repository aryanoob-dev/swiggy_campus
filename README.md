# Swiggy Campus

> **Hungry? Skip the walk.** — A campus food delivery web app built with React (Vite), Node.js/Express, and PostgreSQL (raw `pg`).

## Prerequisites

- **Node.js 18+**
- **PostgreSQL 14+**

## Run with Docker (one command)

```bash
docker compose up --build
```

Open http://localhost:8080. It starts PostgreSQL, the API and the web app, creates the database and loads demo data on the first run (never wipes an existing database). Demo logins are listed below. Settings (all optional) go in a `.env` file: see `.env.example`. Before any public deployment read [`docs/SECURITY.md`](docs/SECURITY.md) (production needs a real `JWT_SECRET` and `SEED_DEMO=false`).

## Setup (without Docker)

### 1. Database & Backend (`server/`)

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your PostgreSQL DATABASE_URL and JWT_SECRET
```

Create the database, load the schema, and seed sample data:

```bash
psql -U postgres -c "CREATE DATABASE swiggy_campus;"
psql -U postgres -d swiggy_campus -f schema.sql
psql -U postgres -d swiggy_campus -f sponsorship.sql   # Campus Connect sponsorship tables (re-runnable)
npm run seed                                          # seed.js, then seed.sponsorship.js
npm run dev
```

*(On Windows PowerShell with PostgreSQL 15/19, use `& "C:\Program Files\PostgreSQL\15\bin\psql.exe" ...` or pass `-p 5433` if using PostgreSQL 19.)*

### 2. Frontend (`client/`)

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Demo Logins

Password for all seeded accounts: **`password123`**

| Role | Email | Restaurant |
|---|---|---|
| Customer | `student@campus.com` | — |
| Restaurant Owner | `owner1@campus.com` | Biryani Junction |
| Restaurant Owner | `owner2@campus.com` | Dosa Corner |
| Restaurant Owner | `owner3@campus.com` | Wok & Roll |
| Restaurant Owner | `owner4@campus.com` | Pizza Point |
| Restaurant Owner | `owner5@campus.com` | Chai & Chill |

**Campus Connect (sponsorship marketplace).** The login page also has a one-click **Demo** switcher.

| Role | Email | Notes |
|---|---|---|
| Student organiser | `student@campus.com` | Cultural Committee, COEP Pune |
| Student organiser | `ananya@campus.com` | Tech Club, IIT Bombay |
| Student organiser | `kabir@campus.com` | Sports Council, NIT Karnataka (college pending) |
| Small sponsor | `owner5@campus.com` | Chai & Chill, ₹1,000–5,000 budget |
| Large sponsor | `owner1@campus.com` | Biryani Junction, ₹20,000–80,000 budget |
| Swiggy verifier | `verifier@campus.com` | Verification queue |

Campus Connect routes: `/campus/student` · `/campus/student/events/new` · `/campus/sponsors` · `/campus/restaurant` · `/campus/restaurant/budget` · `/campus/events` · `/campus/events/:id` · `/campus/proposals` · `/campus/proposals/:id` · `/campus/agreements` · `/campus/agreements/:id` · `/campus/campaigns/:id` · `/campus/results` · `/campus/verify`

Plan: `docs/SPONSORSHIP_PLAN.md` · Defaults and open questions: `docs/ASSUMPTIONS.md`

---

## Campus Connect (sponsorship marketplace)

Students create verified college events and sponsorship packages; restaurants discover events, evaluate ROI, negotiate, confirm an agreement, run a campaign and see results.
Setup, logins and a 5-minute walkthrough: [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md). Design and every guess made: [`docs/SPONSORSHIP_PLAN.md`](docs/SPONSORSHIP_PLAN.md), [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md).

## API Endpoints

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | None | Server & DB health check |
| POST | `/api/auth/register` | None | Register customer or restaurant account |
| POST | `/api/auth/login` | None | Login and receive JWT + user info |
| GET | `/api/restaurants?search=&cuisine=` | None | List and filter campus restaurants |
| GET | `/api/restaurants/:id` | None | Restaurant details & menu grouped by category |
| POST | `/api/orders` | Customer | Place Cash-on-Delivery order (server-computed total) |
| GET | `/api/orders` | Customer | List logged-in customer's orders |
| GET | `/api/orders/:id` | Customer | Single order status & itemized bill |
| GET | `/api/restaurant/orders?status=` | Restaurant | List orders for owner's restaurant |
| PATCH | `/api/restaurant/orders/:id/status` | Restaurant | Advance/reject order status (`PLACED` → `ACCEPTED`/`REJECTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) |
| PATCH | `/api/restaurant/menu/:itemId/stock` | Restaurant | Toggle dish `in_stock` availability |
| PATCH | `/api/restaurant/open` | Restaurant | Toggle restaurant `is_open` status |

---

## Testing & CI

Run these checks locally before opening a pull request to `main` (GitHub Actions runs the same checks automatically via `.github/workflows/ci.yml`):

```bash
# Backend API smoke tests (requires local PostgreSQL seeded via seed.js)
cd server
npm test

# Frontend production build check
cd ../client
npm run build
```

## Security

Rate limiting, locked-down sign-up, input limits, security headers and the findings behind them: [`docs/SECURITY.md`](docs/SECURITY.md). Restaurants cannot self-register; an admin creates them with `node create-restaurant.js` (see the header of that file). Regression tests: `server/security-test.js`.

## Team Workflow

1. Pull the latest `main`: `git checkout main && git pull origin main`
2. Create a feature branch: `git checkout -b feat/your-feature`
3. Commit, push your branch, and open a Pull Request to `main`.

