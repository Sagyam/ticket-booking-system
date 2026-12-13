/**
 * Builds the backend and starts it against a dedicated test database, so the
 * tests exercise the real HTTP API on real Postgres. The compiled build is used
 * (not the TS sources) because Nest needs the decorator metadata tsc emits.
 */
import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    baseUrl: string
    databaseUrl: string
    holdMs: number
  }
}

const backendDir = fileURLToPath(new URL('..', import.meta.url))
const databaseUrl = process.env.TEST_DATABASE_URL ?? 'postgres://tickets:tickets@localhost:5432/tickets_test'
const CART_HOLD_SECONDS = 1

let server: ChildProcess | undefined

export async function setup(project: TestProject) {
  execFileSync('npm', ['run', 'build'], { cwd: backendDir, stdio: 'inherit' })
  await createDatabaseIfMissing(databaseUrl)

  const port = await freePort()
  server = spawn(process.execPath, ['dist/main.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: databaseUrl,
      CART_HOLD_SECONDS: String(CART_HOLD_SECONDS),
      PAYMENT_DELAY_MS: '50',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const baseUrl = `http://localhost:${port}/api`
  await waitForHealthy(baseUrl, server)

  project.provide('baseUrl', baseUrl)
  project.provide('databaseUrl', databaseUrl)
  project.provide('holdMs', CART_HOLD_SECONDS * 1000)
}

export async function teardown() {
  if (!server || server.exitCode !== null) return
  const exited = new Promise((resolve) => server!.once('exit', resolve))
  server.kill('SIGTERM')
  await exited
}

async function createDatabaseIfMissing(url: string) {
  const target = new URL(url)
  const name = decodeURIComponent(target.pathname.slice(1))
  const admin = new URL(url)
  admin.pathname = '/postgres'
  const client = new pg.Client({ connectionString: admin.toString() })
  await client.connect()
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])
    if (!rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`)
  } finally {
    await client.end()
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.once('error', reject)
    srv.listen(0, () => {
      const { port } = srv.address() as { port: number }
      srv.close(() => resolve(port))
    })
  })
}

async function waitForHealthy(baseUrl: string, proc: ChildProcess) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`Backend exited with code ${proc.exitCode} during startup`)
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('Backend did not become healthy within 30 s')
}
