// Resets the database to the default seeded state, in one transaction.
import { readFile } from 'node:fs/promises'
import { pool } from './db.js'

const sql = (name: string) => readFile(new URL(`../db/${name}`, import.meta.url), 'utf8')

export async function resetDatabase() {
  const [schema, seed] = await Promise.all([sql('schema.sql'), sql('seed.sql')])
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(schema)
    await client.query(seed)
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await resetDatabase()
    console.log('Database reset')
  } finally {
    await pool.end()
  }
}
