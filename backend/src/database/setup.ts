/** Database setup: `resetDatabase` wipes and reseeds, `initDatabase` only fills an empty one. */
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { transaction } from './transaction.js'

/** Arbitrary key for the advisory lock that serializes setup across instances. */
const SETUP_LOCK = 4_242_001

const sql = (name: string) => readFile(new URL(`../../db/${name}`, import.meta.url), 'utf8')

async function applySchemaAndSeed(client: pg.PoolClient) {
  const [schema, seed] = await Promise.all([sql('schema.sql'), sql('seed.sql')])
  await client.query(schema)
  await client.query(seed)
}

/** Drops everything and restores the seeded state, in one transaction. */
export async function resetDatabase(pool: pg.Pool) {
  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK])
    await applySchemaAndSeed(client)
  })
}

/**
 * Creates and seeds the schema if it doesn't exist yet; keeps existing data.
 * @returns `true` if the database was initialized.
 */
export async function initDatabase(pool: pg.Pool) {
  return transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK])
    const { rows } = await client.query<{ exists: boolean }>(
      `SELECT to_regclass('public.tiers') IS NOT NULL AS exists`,
    )
    if (rows[0]?.exists) return false
    await applySchemaAndSeed(client)
    return true
  })
}

// CLI: `npm run db:reset`
if (import.meta.url === `file://${process.argv[1]}`) {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  try {
    await resetDatabase(pool)
    console.log('Database reset')
  } finally {
    await pool.end()
  }
}
