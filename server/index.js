/**
 * index.js
 * Entry point for the Swiggy Campus Express API server.
 * Configures CORS, JSON body parsing, API routes, and error handling.
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const db = require('./db');
const { authRouter } = require('./auth');
const { restaurantsRouter, restaurantManageRouter } = require('./restaurants');
const { ordersRouter, restaurantOrdersRouter } = require('./orders');
const sponsorshipRouter = require('./sponsorship');

const app = express();
const PORT = process.env.PORT || 5000;

// A weak or default JWT secret lets anyone forge tokens (including verifier tokens), so production refuses to start with one.
const KNOWN_DEV_SECRETS = ['change-me-dev-only-secret', 'devsecret', 'secret'];
const secret = process.env.JWT_SECRET || '';
if (process.env.NODE_ENV === 'production' && (secret.length < 32 || KNOWN_DEV_SECRETS.includes(secret))) {
  console.error('Refusing to start: set JWT_SECRET to a random value of at least 32 characters (e.g. `openssl rand -hex 32`).');
  process.exit(1);
}
if (KNOWN_DEV_SECRETS.includes(secret)) console.warn('Warning: JWT_SECRET is a known development value. Do not deploy with it.');

// Behind a reverse proxy (docker/nginx) the real client IP is in X-Forwarded-For; needed for per-IP rate limits.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

app.use(helmet()); // security headers, removes X-Powered-By

// Browsers may call the API only from these origins (comma-separated). Same-origin docker deployments do not need CORS.
const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins }));

app.use(express.json({ limit: '100kb' }));

// PostgreSQL text cannot hold a NUL byte (it would crash the query with a 500), so reject it up front in the URL and body.
app.use((req, res, next) => {
  if (/%00|\\u0000/i.test(req.originalUrl + (req.body ? JSON.stringify(req.body) : ''))) {
    return res.status(400).json({ error: 'Invalid characters in request' });
  }
  return next();
});

const limiter = (windowMs, limit, extra = {}) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a while and try again.' }, ...extra,
});
app.use('/api', limiter(60 * 1000, 300)); // generic ceiling per IP
// Login: 10 failures per IP+email and 30 per IP in 15 minutes. Successful logins are not counted.
const loginByAccount = limiter(15 * 60 * 1000, 10, {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').toLowerCase()}`,
});
const loginByIp = limiter(15 * 60 * 1000, 30, { skipSuccessfulRequests: true });
app.use('/api/auth/login', loginByIp, loginByAccount);
app.use('/api/auth/register', limiter(60 * 60 * 1000, 10));

// Health check endpoint (verifies server and PostgreSQL connectivity)
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Health check failed:', err.message);
    return res.status(500).json({ status: 'error', error: 'Database connection failed' });
  }
});

// Phase 1, 2 & 3 routes
app.use('/api/auth', authRouter);
app.use('/api/restaurants', restaurantsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/restaurant', restaurantOrdersRouter);
app.use('/api/restaurant', restaurantManageRouter);
app.use('/api', sponsorshipRouter); // Campus Connect sponsorship marketplace

// Catch-all 404 handler for unknown API routes
app.use('/api', (req, res) => {
  return res.status(404).json({ error: 'API route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  console.error('Unhandled server error:', err);
  return res.status(500).json({ error: 'Internal server error' }); // never echo err.message to clients
});

module.exports = app;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Swiggy Campus API running on http://localhost:${PORT}`);
  });
}
