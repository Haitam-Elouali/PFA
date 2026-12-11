import pg from 'pg'

/**
 * Each test run works on a throw-away PostgreSQL database: it is recreated
 * before the tests load, so no demo data and no development database is ever
 * touched. Test files run one after another (`--test-concurrency=1`), which is
 * what makes a single database safe here.
 *
 * Override with DATABASE_URL_SERVER (maintenance connection) and TEST_DATABASE.
 */
const server =
  process.env.DATABASE_URL_SERVER ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres'
const database = process.env.TEST_DATABASE ?? 'madrassa_test'

const client = new pg.Client({ connectionString: server })
await client.connect()
await client.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`)
await client.query(`CREATE DATABASE ${database}`)
await client.end()

const target = new URL(server)
target.pathname = `/${database}`
process.env.DATABASE_URL = target.toString()

// The schema is created on the throw-away database before the tests import the API.
const { ensureSchema } = await import('../src/server/db')
await ensureSchema()
