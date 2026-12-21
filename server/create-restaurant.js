/**
 * create-restaurant.js
 * Admin tool: creates a restaurant owner account plus its restaurant. Restaurants cannot
 * self-register through the API, so this is the only way to onboard one.
 *
 * Usage: node create-restaurant.js --name "Chai & Chill" --cuisine "Cafe, Snacks" \
 *          --email owner@example.com --password 'at-least-8-chars' [--owner "Owner Name"] \
 *          [--location "Near Library"] [--min-order 0]
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const name = arg('name');
  const cuisine = arg('cuisine');
  const email = (arg('email') || '').trim().toLowerCase();
  const password = arg('password') || '';
  if (!name || !cuisine || !email || password.length < 8 || password.length > 72) {
    console.error('Required: --name --cuisine --email --password (8-72 characters). See the header of this file.');
    process.exitCode = 1;
    return;
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const user = await client.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'restaurant') RETURNING id`,
      [arg('owner') || name, email, await bcrypt.hash(password, 10)]
    );
    const restaurant = await client.query(
      `INSERT INTO restaurants (owner_id, name, cuisine, location, min_order) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [user.rows[0].id, name, cuisine, arg('location') || null, Number.parseInt(arg('min-order'), 10) || 0]
    );
    await client.query('COMMIT');
    console.log(`Created restaurant #${restaurant.rows[0].id} "${name}" with owner login ${email}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err.code === '23505' ? `An account with ${email} already exists.` : `Failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    client.release();
    await db.pool.end();
  }
}

main();
