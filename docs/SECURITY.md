# Security review

Scope: every API route in `server/` (food ordering and Campus Connect), the login/sign-up flow, the client build and the Docker setup.
Method: read all route code, attacked the running API with `curl`, and added regression tests (`server/security-test.js`, part of `npm test` and CI).

## Findings and fixes

| # | Finding (how it was shown) | Severity | Fix |
|---|---|---|---|
| 1 | **Login could be brute-forced.** 40 wrong passwords in a row, all answered 401 | High | Failed logins are limited to 10 per IP+email and 30 per IP per 15 minutes (the per-IP cap also stops password spraying across many emails). Successful logins are not counted. IPv6-safe keys. |
| 2 | **Sign-up could be spammed.** 5 accounts in a second from one IP | Medium | 10 sign-ups per IP per hour. Plus a 300 requests/minute ceiling on the whole API. |
| 3 | **Anyone could register as a restaurant** by sending `role: "restaurant"` | High | Self-service sign-up now creates customers only (403 for any other role). Restaurants are created by an admin: `node create-restaurant.js ...`. The verifier is seeded and cannot be registered. |
| 4 | **Huge inputs crashed the server** (5 KB password, 90 KB name gave a 500) | Medium | Password 8-72 characters, name 100, email 150, phone validated, note 300, delivery place 200, 50 cart lines, quantity 20. Body limit 100 KB (413 above that). Limits match the column sizes. |
| 5 | **Login timing revealed which emails exist** (2 ms for unknown vs 87 ms for known) | Low | A dummy password check runs for unknown emails, so both take the same time. |
| 6 | **Error messages leaked internals** (malformed JSON returned the parser's message; the global handler echoed `err.message`) | Low | Fixed messages only: `Invalid JSON body`, `Internal server error`. Details go to the server log. |
| 7 | **No security headers**, and `X-Powered-By: Express` was sent | Low | `helmet` (nosniff, frame, HSTS, etc.). nginx adds a strict Content-Security-Policy in Docker. |
| 8 | **Huge numbers returned 500** (funding, budget or counteroffer of 99,999,999,999 overflowed the database integer) | Low | Shared `int()` helper rejects numbers above 2,000,000,000 with a 400. |
| 9 | **A NUL byte in text crashed queries** (`?city=%00`) | Low | One middleware rejects NUL bytes in the URL or body with a 400. |
| 10 | **Race on stock:** a checkout could sell a dish that an owner marked out of stock a moment earlier. Reproduced: the test fails (201 instead of 400) without the fix | Medium | The checkout locks the menu rows (`FOR SHARE`) until it commits. |
| 11 | **Order status race:** two simultaneous updates could both pass the check | Low | The update re-checks the old status in SQL (`WHERE status = ...`) and returns 409 if it changed. Illegal jumps such as `DELIVERED -> PLACED` were already blocked and are now covered by a test. |
| 12 | **Public restaurant list exposed owner user ids** | Low | Removed from the public endpoints. |
| 13 | **Hardcoded API URL and CORS** | Medium (deployment) | `VITE_API_URL` for the client, `CORS_ORIGIN` for the server. In Docker the browser uses same-origin `/api`, so no CORS is needed. |
| 14 | **Weak JWT secret could be deployed** | High if deployed | In production (`NODE_ENV=production`) the server refuses to start with a secret under 32 characters or a known development value. |
| 15 | **`react-router` high-severity advisory** (open redirects). Not exploitable here: all navigation targets are internal or server-built | Low in practice | Upgraded to v7; `npm audit` reports 0 vulnerabilities in both server and client. |
| 16 | **Payments unclear to customers** | UX | Checkout says "Pay on delivery: cash or UPI to the delivery person. Online payment is not available yet." |

## Checked and fine

- All 12 data routes I swept without a token return 401; forged `alg=none` tokens are rejected.
- Role and ownership checks (customer vs restaurant vs verifier, own orders, own events, agreement parties only) are covered by the API tests.
- SQL is parameterised everywhere; the one dynamic `ORDER BY` is a whitelist. Order totals and prices are computed on the server.
- Evidence links must be `http(s)` (no `javascript:` links), and open with `rel="noopener noreferrer"`.
- CORS blocks other origins.

## Known limits (not fixed, on purpose)

- **Sign-up reveals whether an email is registered** ("account already exists"). Rate-limited; hiding it would need email verification.
- **Rate limits live in memory.** Fine for one server container; several replicas need a shared store (Redis).
- **Tokens last 7 days, live in browser storage and cannot be revoked.** A role change only applies after the next login. The CSP limits XSS risk; moving to short-lived tokens plus refresh cookies is the proper fix.
- **No HTTPS inside Docker.** Put a TLS terminator (Caddy, a cloud load balancer) in front for any public use.
- **No password reset, email verification or breach-list check.**
- **Demo accounts use `password123`, including the verifier.** Set `SEED_DEMO=false` for anything real and create accounts yourself.
- **Evidence links are user-supplied** and shown to the other party, so a link could point to a phishing page. They are labelled as external links only.
- **`npm audit` covers known advisories only**; it is not a penetration test.

## Deploying safely

1. `NODE_ENV=production`, `JWT_SECRET=$(openssl rand -hex 32)`, a real `DB_PASSWORD`, `SEED_DEMO=false`.
2. Terminate HTTPS in front of the `web` container.
3. Do not publish the `server` or `db` ports (the compose file does not); rate limiting relies on the proxy's `X-Forwarded-For`.
4. Create restaurants with `node create-restaurant.js` (inside the server container: `docker compose exec server node create-restaurant.js ...`).
