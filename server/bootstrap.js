/**
 * bootstrap.js
 * Container start-up: waits for PostgreSQL, creates the schema on a brand-new database,
 * applies the (idempotent) sponsorship migration, and loads demo data once if SEED_DEMO=true
 * and there are no users yet. Never wipes an existing database.
 */

require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const db = require('./db');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sqlFile = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

async function main() {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.query('SELECT 1');
      break;
    } catch (err) {
      if (attempt >= 30) throw new Error(`Database not reachable after 30 tries: ${err.message}`);
      console.log(`Waiting for the database (${attempt}/30)...`);
      await sleep(1000);
    }
  }

  if ((await db.query("SELECT to_regclass('public.users') AS t")).rows[0].t === null) {
    console.log('New database: creating schema');
    await db.query(sqlFile('schema.sql'));
  }
  await db.query(sqlFile('sponsorship.sql'));

  const empty = Number((await db.query('SELECT COUNT(*) AS n FROM users')).rows[0].n) === 0;
  await db.pool.end();
  if (empty && process.env.SEED_DEMO === 'true') {
    console.log('Empty database: loading demo data (SEED_DEMO=true)');
    for (const file of ['seed.js', 'seed.sponsorship.js']) execFileSync('node', [file], { stdio: 'inherit' });
  }
  console.log('Database ready');
}

main().catch((err) => {
  console.error('Bootstrap failed:', err.message);
  process.exit(1);
});
