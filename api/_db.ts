import { attachDatabasePool } from '@vercel/functions';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './_schema.js';

export type Database = NodePgDatabase<typeof schema>;

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const globalState = globalThis as typeof globalThis & {
  talabatnaPool?: pg.Pool;
  talabatnaDb?: Database;
};

function withRequiredSsl(url: string): string {
  const parsed = new URL(url);
  if (!parsed.searchParams.has('sslmode')) {
    parsed.searchParams.set('sslmode', 'require');
  }
  return parsed.toString();
}

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === '') {
    throw new Error('DATABASE_URL is not set');
  }
  return withRequiredSsl(url);
}

function getPool(): pg.Pool {
  if (globalState.talabatnaPool === undefined) {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 3 });
    attachDatabasePool(pool);
    globalState.talabatnaPool = pool;
  }
  return globalState.talabatnaPool;
}

export function getDb(): Database {
  if (globalState.talabatnaDb === undefined) {
    globalState.talabatnaDb = drizzle(getPool(), { schema });
  }
  return globalState.talabatnaDb;
}
