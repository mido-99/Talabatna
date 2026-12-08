import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const testSchema = 'talabatna_test';
const migrationsDirectory = fileURLToPath(new URL('../drizzle', import.meta.url));
const lockName = 'talabatna_test';

export interface TestDatabase {
  readonly client: pg.Client;
  truncate(): Promise<void>;
  teardown(): Promise<void>;
}

function testDatabaseUrl(): string {
  const configured = process.env.TEST_DATABASE_URL;
  if (configured === undefined || configured === '') {
    throw new Error('TEST_DATABASE_URL is not set');
  }

  const url = new URL(configured);
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (isLocal && !url.searchParams.has('sslmode')) {
    url.searchParams.set('sslmode', 'disable');
  }
  return url.toString();
}

function migrationSql(): string {
  return readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => readFileSync(join(migrationsDirectory, file), 'utf8'))
    .join('\n')
    .replaceAll('"talabatna"', `"${testSchema}"`);
}

async function truncate(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ tablename: string }>(
    'select tablename from pg_tables where schemaname = $1',
    [testSchema],
  );
  if (rows.length === 0) {
    return;
  }

  const tables = rows.map((row) => `"${testSchema}"."${row.tablename}"`).join(', ');
  await client.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

/**
 * Prepares the throwaway schema and hands the caller a client that also holds
 * an advisory lock, so test files sharing the schema run one at a time.
 * Routes must be imported after this resolves: their modules read the schema
 * name at load time, and the database URL at first query.
 */
export async function setupTestDatabase(): Promise<TestDatabase> {
  const url = testDatabaseUrl();
  const client = new pg.Client({ connectionString: url });

  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockName]);
    await client.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
    await client.query(`CREATE SCHEMA "${testSchema}"`);
    await client.query(migrationSql());

    process.env.DATABASE_URL = url;
    process.env.TALABATNA_DB_SCHEMA = testSchema;

    await truncate(client);
  } catch (error) {
    await client.end();
    throw error;
  }

  return {
    client,
    truncate: () => truncate(client),
    teardown: async () => {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockName]);
      await client.end();
    },
  };
}

export function jsonRequest(path: string, method: string, body?: unknown, token?: string): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (token !== undefined) {
    headers.set('authorization', `Bearer ${token}`);
  }

  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
