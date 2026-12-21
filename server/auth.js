/**
 * auth.js
 * Provides registration and login endpoints (/api/auth/register, /api/auth/login)
 * as well as JWT authentication (requireAuth) and role authorization (requireRole) middleware.
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{7,13}$/;
// bcrypt ignores everything after 72 bytes and slows down on huge inputs, so cap the length.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;
// Compared against when the email is unknown, so a miss takes as long as a wrong password (no email enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  return process.env.JWT_SECRET;
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

/**
 * POST /api/auth/register
 * Registers a new customer account and returns { token, user }.
 * Restaurant and verifier accounts are never self-service: restaurants are created by an admin
 * (server/create-restaurant.js) and the verifier is seeded, so a stranger cannot become a sponsor.
 */
router.post('/register', async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const role = req.body.role ? String(req.body.role).trim() : 'customer';

    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Name is required (up to 100 characters)' });
    }
    if (!email || email.length > 150 || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (phone && !PHONE_REGEX.test(phone)) {
      return res.status(400).json({ error: 'Please enter a valid phone number' });
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return res.status(400).json({ error: `Password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters long` });
    }
    if (role !== 'customer') {
      return res.status(403).json({ error: 'Restaurant accounts are created by the Swiggy Campus team. Sign up as a customer.' });
    }

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await db.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, phone, role`,
      [name, email, phone || null, passwordHash, role]
    );

    const createdUser = result.rows[0];
    const token = signToken(createdUser);

    return res.status(201).json({
      token,
      user: {
        id: createdUser.id,
        name: createdUser.name,
        email: createdUser.email,
        phone: createdUser.phone,
        role: createdUser.role,
        restaurantId: null,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to register user' });
  }
});

/**
 * POST /api/auth/login
 * Authenticates an existing user and returns { token, user }.
 * Attaches restaurantId when the user's role is 'restaurant'.
 */
router.post('/login', async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (!password || password.length > PASSWORD_MAX) {
      return res.status(400).json({ error: 'Password is required' });
    }

    const result = await db.query(
      'SELECT id, name, email, phone, password_hash, role FROM users WHERE email = $1',
      [email]
    );

    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    let restaurantId = null;
    if (user.role === 'restaurant') {
      const restResult = await db.query(
        'SELECT id FROM restaurants WHERE owner_id = $1 LIMIT 1',
        [user.id]
      );
      if (restResult.rows.length > 0) {
        restaurantId = restResult.rows[0].id;
      }
    }

    const token = signToken(user);

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        restaurantId,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to log in' });
  }
});

/**
 * Middleware: requireAuth
 * Verifies the Bearer JWT from the Authorization header and sets req.user = { id, role }.
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = { id: decoded.id, role: decoded.role };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Middleware factory: requireRole
 * Restricts route access to users whose req.user.role matches one of the allowed roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action' });
    }
    return next();
  };
}

module.exports = {
  authRouter: router,
  requireAuth,
  requireRole,
};
