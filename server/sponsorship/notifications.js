/**
 * sponsorship/notifications.js
 * In-app notification bell: list (latest 30 + unread count), mark one read, mark all read.
 */

const express = require('express');
const db = require('../db');
const { requireAuth } = require('../auth');
const { route, idParam } = require('./util');

const router = express.Router();

// GET /api/notifications -> { unread, items }
router.get('/notifications', requireAuth, route(async (req, res) => {
  const [items, unread] = await Promise.all([
    db.query(
      `SELECT id, title, body, link, is_read, created_at FROM notifications
       WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`,
      [req.user.id]
    ),
    db.query('SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read', [req.user.id]),
  ]);
  return res.json({ unread: unread.rows[0].n, items: items.rows });
}));

// POST /api/notifications/read-all (declared before :id)
router.post('/notifications/read-all', requireAuth, route(async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user.id]);
  return res.json({ ok: true });
}));

// POST /api/notifications/:id/read — only the owner's own notification is touched
router.post('/notifications/:id/read', requireAuth, route(async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [idParam(req.params.id), req.user.id]);
  return res.json({ ok: true });
}));

module.exports = router;
